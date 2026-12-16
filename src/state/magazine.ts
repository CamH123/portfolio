import { pages, sections } from "../magazine/content"
import type { PageSections } from "../magazine/buildPages"

const MOBILE_BREAKPOINT = "(max-width: 39.99rem)"
const COVER_EXIT_DELAY_MS = 200

export type FlipDriver = { flip(page: number): void; flipNext(): void; flipPrev(): void }
export type MagazineState = { currentPage: number; isSinglePage: boolean; isCoverNoteVisible: boolean; isFlipping: boolean }

type Listener = (state: MagazineState) => void

const mediaQuery = window.matchMedia(MOBILE_BREAKPOINT)
const listeners = new Set<Listener>()
let driver: FlipDriver | null = null
let coverExitTimeout: ReturnType<typeof setTimeout> | null = null

let state: MagazineState = {
    currentPage: 0,
    isSinglePage: mediaQuery.matches,
    isCoverNoteVisible: true,
    isFlipping: false,
}

function update(patch: Partial<MagazineState>): void {
    state = { ...state, ...patch }
    listeners.forEach((listener) => listener(state));
}

mediaQuery.addEventListener("change", () => update({ isSinglePage: mediaQuery.matches }));

function flipToPage(page: number): void {
    if (state.isFlipping) return;

    if (state.currentPage === 0 && page !== 0) {
        if (coverExitTimeout) return;

        update({ isCoverNoteVisible: false });
        coverExitTimeout = setTimeout(() => {
            coverExitTimeout = null;
            driver?.flip(page);
        }, COVER_EXIT_DELAY_MS);
        return;
    }

    update({ currentPage: page });
    driver?.flip(page);
}

export const magazine: {
    readonly state: MagazineState
    readonly sections: PageSections
    readonly pageCount: number
    subscribe(listener: Listener): () => void
    setDriver(newDriver: FlipDriver): void
    flipToPage(page: number): void
    flipNext(): void
    flipPrev(): void
    handlePageFlip(page: number): void
    handleFlipState(isFlipping: boolean): void
} = {
    get state() {
        return state;
    },
    sections,
    pageCount: pages.length,

    subscribe(listener) {
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    },

    setDriver(newDriver) {
        driver = newDriver;
    },

    flipToPage,

    flipNext() {
        if (state.currentPage === 0) {
            flipToPage(1);
            return;
        }
        driver?.flipNext();
    },

    flipPrev() {
        driver?.flipPrev();
    },

    handlePageFlip(page) {
        const isReturningToCover = page === 0 && state.currentPage !== 0;

        if (isReturningToCover) {
            update({ currentPage: page, isCoverNoteVisible: false });
            requestAnimationFrame(() => {
                requestAnimationFrame(() => update({ isCoverNoteVisible: true }));
            });
        } else {
            update({ currentPage: page, isCoverNoteVisible: page === 0 });
        }
    },

    handleFlipState(isFlipping) {
        update({ isFlipping });
    },
};
