import "./style.css";
import { Stage } from "./core/Stage";
import { Pointer } from "./core/Pointer";
import { Animator } from "./core/Tween";
import { CameraRig } from "./scene/CameraRig";
import { Desk } from "./scene/Desk";
import { Lights } from "./scene/Lights";
import { Book } from "./magazine/Book";
import { PageManager } from "./magazine/PageManager";
import { Header3D } from "./ui/Header3D";
import { A11yNav } from "./ui/A11yNav";
import { StickyNote3D } from "./ui/StickyNote3D";
import { BusinessCard3D } from "./ui/BusinessCard3D";

const canvas = document.querySelector<HTMLCanvasElement>("canvas#scene");
if (!canvas) throw new Error("Missing canvas#scene");

const stage = new Stage(canvas);
const pointer = new Pointer(stage);
const animator = new Animator(stage);
const rig = new CameraRig(stage);

new Desk(stage, rig);
new Lights(stage, rig);
new A11yNav();

const book = new Book(stage, pointer, animator);
const header = new Header3D(stage, pointer);
rig.onLayout((layout) => {
  book.applyLayout(layout);
  header.applyLayout(layout);
});

new PageManager(stage, book, rig);
new StickyNote3D(stage, rig, animator);
new BusinessCard3D(stage, pointer, rig, animator);

stage.start();
