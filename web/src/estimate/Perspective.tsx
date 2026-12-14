import { Maximize2, X } from "lucide-react";
import drawing from "./cedar-house.webp";
import { useRef } from "react";

const description = "Architectural perspective of a cedar and glass house on a wooded hillside";

export default function Perspective() {
  const viewer = useRef<HTMLDialogElement>(null);
  return <figure className="perspective">
    <button type="button" className="drawing" aria-label="Enlarge architectural drawing"
      onClick={() => viewer.current?.showModal()}>
      <img src={drawing} alt={description} width="1536" height="1024" fetchPriority="high" />
      <span className="drawing-caption"><Maximize2 size={14} /> Cedar House <i /> Perspective</span>
    </button>
    <dialog ref={viewer} aria-label="Cedar House perspective" onClick={() => viewer.current?.close()}>
      <button type="button" aria-label="Close drawing"><X /></button>
      <img loading="lazy" src={drawing} alt={description} width="1536" height="1024" />
    </dialog>
  </figure>;
}
