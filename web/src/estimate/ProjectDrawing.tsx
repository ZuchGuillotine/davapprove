// Small elevation studies share the same ground line, ink and cedar hatch.
const elevations: Record<string, string> = {
  new_sfr: "M5 22 25 7l19 15M9 19v21h33V20M15 40V25h20v15M22 25v15M28 25v15M22 20v-5h6v5ZM44 24h21v16M40 22h29M47 40V28h14v12m-10 0V28m5 12V28",
  adu: "M11 40V21h36v19M7 21h44L29 9 7 21ZM17 40V26h9v14M31 26h11v9H31Zm5 0v9M57 40v-9M49 31h16l-5-9h3l-6-13-6 13h3Z",
  addition: "M5 20 22 8l17 12M9 17v23h27V18M14 40V25h8v15M26 24h6v9h-6ZM36 25h30m-3 0v15M43 40V29h14v11M50 29v11M53 10v11M47.5 15.5h11",
  accessory: "M4 19 34 7l31 12H4Zm5 0v21h52V19M15 40V24h31v16M15 28h31M15 32h31M15 36h31M50 40V24h7v16",
  rebuild: "M9 40V22l13-9 14 9v18M5 25l17-12 18 12M16 40V26h12v14M22 26v14M40 15a12 12 0 0 1 22 4m-6-2 6 3 2-7M63 26a12 12 0 0 1-22 1m6 2-7-3-1 7",
  shoreline_structure: "M5 34q4-4 10 0t10 0 10 0 10 0 10 0 10 0M7 22h56v4H7ZM12 26v10m21-10v8m24-8v9M12 22V11m21 11V11m24 11V11M12 14q10 5 21 0 12 5 24 0",
  short_plat: "M9 9h51v26H9ZM26 9v26M43 9v26M13 15h9v12h-9ZM30 15h9v12h-9ZM47 15h9v12h-9ZM17 27v8m17-8v8m17-8v8",
  clearing: "M18 35v-7M8 28h20l-7-10h4L18 5l-8 13h5ZM39 30v-5m-7 0h14L39 11ZM4 38l40-9h20M21 39l26-6h17M43 39l8-2h13",
  trade_only: "M7 39V16h35v23ZM9 13h31M29 28a8 8 0 1 0 0 .1M22 20v16m-8-8h16M33 20v15m4-15v15M50 40V10h11v30M61 18q6 0 6 9v4q0 4-6 2M57 15l-4 7h5l-4 7",
};

export default function ProjectDrawing({ type }: { type: string }) {
  return <svg aria-hidden="true" viewBox="0 0 70 49" fill="none" stroke="currentColor" strokeLinejoin="round">
    <path opacity=".25" strokeWidth=".7" d="M2 19h66M9 5v39M61 5v39M2 43h62" />
    <path d={elevations[type]} strokeWidth="1.35" />
    <path strokeWidth="1.7" d="M3 40h64" />
    <path stroke="#a85e32" d="M9 43l3-3m1 3 3-3m1 3 3-3m1 3 3-3m1 3 3-3m1 3 3-3m1 3 3-3m1 3 3-3m1 3 3-3" />
  </svg>;
}
