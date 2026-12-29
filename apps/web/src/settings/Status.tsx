export const Status = ({ ready, text }: { ready: boolean; text: string }) => <span className="small"><i className={`dot ${ready ? "done" : "failed"}`} />{text}</span>;
