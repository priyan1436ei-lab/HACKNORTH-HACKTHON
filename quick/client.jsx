import React from "react";
import { createRoot } from "react-dom/client";
import { Aegis } from "../src/Aegis";
sessionStorage.keyAegis = location.hash.slice(1) || sessionStorage.keyAegis;
history.replaceState(null, "", "/");
createRoot(document.getElementById("root")).render(
  <Aegis
    token={sessionStorage.keyAegis}
    close={() => {
      sessionStorage.clear();
      location.replace("about:blank");
    }}
  />,
);
