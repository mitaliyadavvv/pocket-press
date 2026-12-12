import { useEffect, useState } from "react";
import { Landing } from "./screens/Landing";
import { Library } from "./screens/Library";
import { Editor } from "./screens/Editor";
import { Reader } from "./screens/Reader";

// tiny hash router: #/  #/library  #/edit/<id>  #/view/<id>
const parse = () => (location.hash.replace(/^#\/?/, "") || "").split("/").filter(Boolean);

export function App() {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => { setRoute(parse()); window.scrollTo(0, 0); };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  const [a, b] = route;
  if (a === "library") return <Library />;
  if (a === "edit" && b) return <Editor key={b} id={b} />;
  if ((a === "view" || a === "read") && b) return <Reader key={b} id={b} />;
  return <Landing />;
}
