import { CONTACT_LINKS, EXPERIENCE, NAME, PROJECTS, SUBTITLE } from "./businessCardContent";

const LABEL = "Business card";

export class BusinessCardA11y {
  private root = document.createElement("div");
  private trigger = document.createElement("button");
  private dialog = document.createElement("div");

  constructor(onOpen: () => void) {
    this.root.className = "sr-only";

    this.trigger.type = "button";
    this.trigger.textContent = LABEL;
    this.trigger.setAttribute("aria-haspopup", "dialog");
    this.trigger.setAttribute("aria-expanded", "false");
    this.trigger.addEventListener("click", onOpen);

    this.dialog.setAttribute("role", "dialog");
    this.dialog.setAttribute("aria-modal", "true");
    this.dialog.setAttribute("aria-label", LABEL);
    this.dialog.tabIndex = -1;
    this.dialog.hidden = true;
    this.dialog.append(...this.buildContent());

    this.root.append(this.trigger, this.dialog);
    document.body.append(this.root);
  }

  setAvailable(available: boolean): void {
    this.trigger.hidden = !available;
  }

  setOpen(open: boolean): void {
    this.trigger.setAttribute("aria-expanded", String(open));
    this.dialog.hidden = !open;
    if (open) this.dialog.focus();
    else requestAnimationFrame(() => this.trigger.focus());
  }

  private buildContent(): HTMLElement[] {
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) => {
      const node = document.createElement(tag);
      if (text) node.textContent = text;
      return node;
    };

    const header = el("header");
    header.append(el("p", NAME), el("p", SUBTITLE));

    const experience = el("section");
    experience.append(el("h2", "Experience"));
    for (const item of EXPERIENCE) {
      const article = el("article");
      article.append(el("h3", item.title), el("p", item.date), el("p", item.description));
      experience.append(article);
    }

    const projects = el("section");
    projects.append(el("h2", "Projects"));
    for (const item of PROJECTS) {
      const article = el("article");
      article.append(el("h3", item.title), el("p", item.description));
      projects.append(article);
    }

    const footer = el("footer");
    footer.append(el("p", "Contact"));
    for (const { label, href } of CONTACT_LINKS) {
      const anchor = el("a", label);
      anchor.href = href;
      if (!href.startsWith("mailto:")) {
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
      }
      footer.append(anchor);
    }

    return [header, experience, projects, footer];
  }
}
