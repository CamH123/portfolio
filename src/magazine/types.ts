export interface Entity {
    title: string;
    subtitle: string;
    image: string;
    pageRange?: string;
    detailPages?: ((pageNumber: number) => PageDef)[];
}

export interface Chapter {
    chapterNumber: string;
    chapterName: string;
    entityGroups: Entity[][];
}

export interface ProjectItemData {
    pageRange: string;
    title: string;
    subtitle: string;
    image: string;
}

export interface NarrativeData {
    title: string;
    time?: string;
    image: string;
    caption: string;
    description: string;
}

export interface MediaItem {
    image: string;
    caption: string;
}

export interface ProjectLink {
    label: string;
    href: string;
}

export type PageDef =
    | { type: "cover" }
    | { type: "backCover" }
    | { type: "about"; pageNumber: number }
    | { type: "aboutCollage"; pageNumber: number }
    | { type: "chapterIndex"; pageNumber: number; chapterNumber: string; chapterName: string; items: ProjectItemData[]; showTitle: boolean }
    | { type: "narrative"; pageNumber: number; data: NarrativeData }
    | { type: "media"; pageNumber: number; items: MediaItem[]; links?: ProjectLink[] }
    | { type: "skills"; pageNumber: number }
    | { type: "contact"; pageNumber: number };
