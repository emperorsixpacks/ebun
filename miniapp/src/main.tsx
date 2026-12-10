import "@fontsource-variable/bricolage-grotesque/wdth.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import "./wallet/appkit";
import { createRoot } from "react-dom/client";
import { Kit } from "./Kit";
import { WalletTest } from "./WalletTest";

const q = new URLSearchParams(location.search);
createRoot(document.getElementById("root")!).render(q.has("kit") ? <Kit /> : <WalletTest />);
