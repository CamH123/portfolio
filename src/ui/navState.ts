import type { PageSections } from "../magazine/buildPages";
import type { MagazineState } from "../state/magazine";

export const NAV_TITLES = ["cover", "about", "experience", "projects", "skills", "contact"] as const;

export type NavItem = { title: string; number: string };

export const NAV_ITEMS: NavItem[] = NAV_TITLES.map((title, index) => ({
  title,
  number: String(index).padStart(2, "0"),
}));

export function isSectionActive(title: string, state: MagazineState, sections: PageSections): boolean {
  const range = sections[title];
  if (!range) return false;

  const lastSectionEnd = Math.max(...Object.values(sections).map((section) => section.end));
  const spreadMate = state.currentPage % 2 === 0 ? state.currentPage - 1 : state.currentPage + 1;
  const isBackCover = state.currentPage > lastSectionEnd;

  return (
    (state.currentPage >= range.start && state.currentPage <= range.end) ||
    (!state.isSinglePage && spreadMate >= range.start && spreadMate <= range.end) ||
    (isBackCover && range.end === lastSectionEnd)
  );
}
