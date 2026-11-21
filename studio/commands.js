
const labelOf = button => button.getAttribute("aria-label") || button.textContent.trim();

function commandSurface(button) {
  if (!button.isConnected || button.disabled || button.getAttribute("aria-disabled") === "true" ||
      button.closest("[hidden], [inert]")) return null;
  const disclosure = button.closest("details:not([open])");
  if ((disclosure || button).getClientRects().length) return {disclosure};
  const popover = button.closest("[popover]");
  if (popover?.id) {
    const trigger = [...document.querySelectorAll("button[popovertarget]")].find(candidate =>
      candidate.popoverTargetElement === popover && !popover.contains(candidate) &&
      candidate.getClientRects().length);
    if (trigger) return {focus: trigger};
  }
  if (button.hasAttribute("data-studio-command-code")) {
    const reveal = document.querySelector('.tabs button[data-mode="code"]');
    if (reveal?.getClientRects().length) return {reveal};
  }
  return null;
}

export function bindCommands(dialog, trigger, diagram, busy) {
  const search = dialog.querySelector("input");
  const list = dialog.querySelector("[role=listbox]");
  const status = dialog.querySelector("[role=status]");
  let invoker, options = [], selected = 0, stale = false;

  const draw = () => {
    search.removeAttribute("aria-activedescendant");
    list.replaceChildren(...options.map((button, index) => {
      const option = document.createElement("li");
      option.id = "studio-command-" + index;
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(index === selected));
      const name = document.createElement("span");
      name.textContent = labelOf(button);
      const area = document.createElement("small");
      area.textContent = button.dataset.studioCommand;
      option.append(name, area);
      option.addEventListener("click", () => execute(index));
      return option;
    }));
    if (list.children[selected]) {
      search.setAttribute("aria-activedescendant", list.children[selected].id);
      list.children[selected].scrollIntoView({block:"nearest"});
    }
  };

  const refresh = () => {
    const terms = search.value.toLowerCase().trim().split(/\s+/);
    const prefix = terms.join(" ");
    options = stale ? [] : [...document.querySelectorAll("button[data-studio-command]")].filter(button => {
      const name = [labelOf(button), button.dataset.studioCommand, button.dataset.studioCommandAliases]
        .filter(Boolean).join(" ").toLowerCase();
      return commandSurface(button) && terms.every(term => name.includes(term));
    }).sort((a, b) => {
      const rank = button => prefix && labelOf(button).toLowerCase() === prefix ? 0 :
        labelOf(button).toLowerCase().startsWith(prefix) ? 1 : 2;
      return rank(a) - rank(b) || labelOf(a).localeCompare(labelOf(b));
    });
    selected = prefix ? 0 : -1;
    status.textContent = stale ? "The diagram changed. Close Commands and reopen it." :
      options.length ? options.length + (options.length === 1 ? " command" : " commands") : "No matching commands";
    draw();
  };

  const execute = index => {
    const action = options[index];
    if (!action || stale) return;
    if (busy()) {
      status.textContent = "Studio is finishing a project operation.";
      return;
    }
    const surface = commandSurface(action);
    if (!surface) {
      refresh();
      return;
    }
    dialog.close();
    if (surface.reveal) surface.reveal.click();
    if (surface.disclosure) surface.disclosure.open = true;
    (surface.focus || action).focus({preventScroll:true});
    action.click();
  };

  const open = () => {
    if (busy() || document.querySelector("dialog[open]")) return false;
    invoker = document.activeElement;
    stale = false;
    search.value = "";
    dialog.showModal();
    refresh();
    search.focus();
    return true;
  };

  trigger.addEventListener("click", open);
  dialog.addEventListener("close", () => {
    // A command that moved focus or opened another dialog owns its new focus.
    if (document.activeElement === document.body)
      (invoker?.isConnected ? invoker : trigger)?.focus({preventScroll:true});
  });
  search.addEventListener("input", refresh);
  search.addEventListener("keydown", event => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Enter") {
      event.preventDefault();
      return;
    }
    if (!options.length || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
    event.preventDefault();
    selected = selected === -1 ? (event.key === "ArrowDown" ? 0 : options.length - 1) :
      (selected + options.length + (event.key === "ArrowDown" ? 1 : -1)) % options.length;
    draw();
  });
  search.addEventListener("keyup", event => {
    if (event.key === "Enter" && !event.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      execute(selected);
    }
  });
  document.addEventListener("keydown", event => {
    if (!event.defaultPrevented && !event.isComposing && (event.ctrlKey || event.metaKey) &&
        event.shiftKey && !event.altKey && event.key.toLowerCase() === "p" && open()) event.preventDefault();
  });
  const invalidate = event => {
    if (dialog.open && event?.detail?.reason !== "viewport") {
      stale = true;
      refresh();
    }
  };
  diagram.addEventListener("diagramengine:change", invalidate);
  diagram.addEventListener("diagramengine:selection", invalidate);
  return invalidate;
}
