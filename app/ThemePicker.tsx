/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useEffect, useState } from "react";

const THEMES = [
  { id: "navy", name: "Navy & Bronze", bg: "#0a0d16", accent: "#d9822b" },
  { id: "midnight", name: "Midnight Violet", bg: "#0c0a18", accent: "#9b7bff" },
  { id: "forest", name: "Forest", bg: "#08110e", accent: "#34c98a" },
  { id: "crimson", name: "Crimson", bg: "#100a0c", accent: "#e5484d" },
  { id: "arctic", name: "Arctic", bg: "#080f14", accent: "#2eb8e6" },
  { id: "rose", name: "Rose", bg: "#120a10", accent: "#ec6bb0" },
  { id: "graphite", name: "Graphite", bg: "#0d0d0e", accent: "#e8e8ec" },
];

export default function ThemePicker() {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState("navy");

  useEffect(() => {
    setTheme(localStorage.getItem("hf-theme") || "navy");
  }, []);

  function pick(id: string) {
    setTheme(id);
    localStorage.setItem("hf-theme", id);
    if (id === "navy") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", id);
    setOpen(false);
  }

  return (
    <div style={{ position: "fixed", right: 18, bottom: 18, zIndex: 9999 }}>
      {open && (
        <div
          style={{
            position: "absolute", right: 0, bottom: 52, width: 220, padding: 8,
            background: "var(--forge-steel)", border: "1px solid var(--forge-border)",
            borderRadius: 18, boxShadow: "0 12px 40px rgba(0,0,0,0.5)",
          }}
        >
          <div style={{ fontSize: 11, color: "var(--forge-faint)", padding: "6px 10px 8px", fontWeight: 700 }}>THEME</div>
          {THEMES.map((t) => (
            <button
              key={t.id}
              onClick={() => pick(t.id)}
              style={{
                display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "8px 10px",
                borderRadius: 12, border: "none", cursor: "pointer", fontSize: 13, textAlign: "left",
                background: theme === t.id ? "var(--forge-iron)" : "transparent",
                color: "var(--forge-text)",
              }}
            >
              <span style={{
                width: 26, height: 26, borderRadius: "50%", flexShrink: 0,
                background: `linear-gradient(135deg, ${t.bg} 50%, ${t.accent} 50%)`,
                border: "1px solid rgba(255,255,255,0.2)",
              }} />
              {t.name}
              {theme === t.id && <span style={{ marginLeft: "auto", color: "var(--forge-ember)" }}>✓</span>}
            </button>
          ))}
        </div>
      )}
      <button
        onClick={() => setOpen(!open)}
        aria-label="Change theme"
        title="Theme"
        style={{
          width: 42, height: 42, borderRadius: "50%", cursor: "pointer", fontSize: 18,
          background: "var(--forge-steel)", border: "1px solid var(--forge-border)",
          color: "var(--forge-ember)", display: "flex", alignItems: "center", justifyContent: "center",
        }}
      >
        🎨
      </button>
    </div>
  );
}
