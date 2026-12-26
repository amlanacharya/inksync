import { useEffect, useState } from "react";

// True once this install's own handwriting font has been loaded. Without one, the server answers with no content.
export const useMyHand = () => {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void (async () => {
      const response = await fetch("/api/fonts/my-hand");
      if (response.status !== 200) return;
      document.fonts.add(await new FontFace("My Hand", await response.arrayBuffer()).load());
      setReady(true);
    })().catch(() => {});
  }, []);
  return ready;
};
