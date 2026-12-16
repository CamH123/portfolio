import { magazine, type MagazineState } from "../state/magazine";
import { isSectionActive, NAV_ITEMS } from "./navState";

const NAME = "Cameron Huang";

export class A11yNav {
  private buttons = new Map<string, HTMLButtonElement>();

  constructor() {
    const nav = document.getElementById("a11y-nav");
    if (!nav) throw new Error("Missing #a11y-nav element");

    nav.append(this.createButton("name", NAME, () => magazine.flipToPage(0)));
    for (const item of NAV_ITEMS) {
      const button = this.createButton(item.title, `${item.number} ${item.title}`, () => {
        const range = magazine.sections[item.title];
        if (range) magazine.flipToPage(range.start);
      });
      this.buttons.set(item.title, button);
      nav.append(button);
    }

    magazine.subscribe((state) => this.update(state));
    this.update(magazine.state);
  }

  private createButton(key: string, label: string, onClick: () => void): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.section = key;
    button.textContent = label;
    button.addEventListener("click", onClick);
    return button;
  }

  private update(state: MagazineState): void {
    for (const [title, button] of this.buttons) {
      if (isSectionActive(title, state, magazine.sections)) {
        button.setAttribute("aria-current", "page");
      } else {
        button.removeAttribute("aria-current");
      }
    }
  }
}
