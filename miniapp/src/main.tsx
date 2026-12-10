import "@fontsource-variable/bricolage-grotesque/wdth.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import "./wallet/appkit";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Kit } from "./Kit";

createRoot(document.getElementById("root")!).render(new URLSearchParams(location.search).has("kit") ? <Kit /> : <App />);
