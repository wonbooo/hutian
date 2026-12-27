import { Annotation } from "./annotation";
import { Codes } from "./codes";
import { Picker, Vision } from "./color-tools";
import { Batch } from "./image-batch";
import { ImageStage } from "./image-source";
import { Ocr } from "./ocr";

type ImageToolId =
  | "picker"
  | "qr"
  | "image64"
  | "convert"
  | "resize"
  | "vision"
  | "ruler"
  | "annotate"
  | "ocr";
export default function ImageTools({
  id,
  active,
  initial,
  file,
}: {
  id: ImageToolId;
  active: boolean;
  initial?: string;
  file?: File;
}) {
  switch (id) {
    case "convert":
    case "resize":
      return <Batch active={active} initial={file} resize={id === "resize"} />;
    case "qr":
    case "image64":
      return <Codes qr={id === "qr"} initial={initial} file={file} active={active} />;
    case "picker":
      return <Picker active={active} initial={file} />;
    case "vision":
      return <Vision active={active} initial={file} />;
    case "annotate":
    case "ruler":
      return (
        <ImageStage active={active} initial={file}>
          {(image) => <Annotation image={image} ruler={id === "ruler"} />}
        </ImageStage>
      );
    case "ocr":
      return (
        <ImageStage active={active} initial={file}>
          {(image) => <Ocr image={image} />}
        </ImageStage>
      );
  }
}
