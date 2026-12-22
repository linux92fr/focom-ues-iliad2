import { useEffect, useState } from "react";

const SimulateurMobilite = () => {
  const [height, setHeight] = useState(1800);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type !== "gepp-simulateur-resize") return;
      const nextHeight = Number(event.data.height);
      if (Number.isFinite(nextHeight)) {
        setHeight(Math.max(1200, Math.min(nextHeight, 10000)));
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  return (
    <main className="w-full bg-background" aria-label="Simulateur GEPP 2027">
      <iframe
        title="Simulateur GEPP 2027"
        src="/simulateur-gepp-2027.html"
        className="block w-full border-0"
        style={{ height: `${height}px`, minHeight: "1200px" }}
        loading="eager"
      />
    </main>
  );
};

export default SimulateurMobilite;
