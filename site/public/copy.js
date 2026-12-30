// A copy button next to each command. Without this file, a click still selects the whole command.
const pt = document.documentElement.lang === "pt-BR";
const text = pt ? { copy: "Copiar", copied: "Copiado", label: "Copiar o comando" } : { copy: "Copy", copied: "Copied", label: "Copy the command" };

if (navigator.clipboard) for (const command of document.querySelectorAll(".command")) {
  const button = document.createElement("button");
  const status = document.createElement("span");
  const box = document.createElement("span");
  button.type = "button";
  button.className = "copy";
  button.textContent = text.copy;
  button.setAttribute("aria-label", `${text.label}: ${command.textContent}`);
  status.className = "unseen";
  status.setAttribute("role", "status");
  box.className = "command-box";
  command.replaceWith(box);
  box.append(command, button, status);

  let timer;
  button.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(command.textContent); }
    catch { getSelection().selectAllChildren(command); return; }
    button.textContent = status.textContent = text.copied;
    clearTimeout(timer);
    timer = setTimeout(() => { button.textContent = text.copy; status.textContent = ""; }, 2000);
  });
}
