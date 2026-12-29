import { type Node, getViewportForBounds, useReactFlow, useViewportStore } from "@xyflow/react";
import { useEffect } from "react";

/** Also in style.css. Fixed, so the graph can be fitted before anything is measured. */
export const SIZE = { width: 190, height: 88 };

/** Tall enough for the reviewers, which are the only ones side by side. */
export const graphHeight = (rows: number) => Math.min(560, Math.max(290, rows * 110 + 40));
export const FIT = { padding: "16px", maxZoom: 1 } as const;

/**
 * Fits the graph when its size on the screen or its steps change. Worked out from the positions, all known here:
 * React Flow's own fitView may still have the previous nodes at that moment.
 */
export function useFit(nodes: Node[]) {
  const { setViewport } = useReactFlow();
  const width = useViewportStore((s) => s.width);
  const height = useViewportStore((s) => s.height);
  const xs = nodes.map((n) => n.position.x);
  const ys = nodes.map((n) => n.position.y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  const [w, h] = [Math.max(...xs) - x + SIZE.width, Math.max(...ys) - y + SIZE.height];
  useEffect(() => {
    if (width && height) void setViewport(getViewportForBounds({ x, y, width: w, height: h }, width, height, 0.2, FIT.maxZoom, FIT.padding));
  }, [setViewport, width, height, x, y, w, h]);
}
