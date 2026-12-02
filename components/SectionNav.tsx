"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface NavItem {
  id: string;
  label: string;
}

/** Posisi bawah bar filter yang menempel (termasuk jarak dari atas layar, mis. top bar di mobile), supaya judul bagian tidak tertutup. */
const offset = () => {
  const bar = document.querySelector(".filter-bar") as HTMLElement | null;
  if (!bar) return 0;
  return (parseFloat(getComputedStyle(bar).top) || 0) + bar.offsetHeight;
};

function goTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const top = el.getBoundingClientRect().top + window.scrollY - offset() - 12;
  window.scrollTo({ top, behavior: "smooth" });
}

/**
 * Navigasi antar bagian: deretan chip di atas halaman dan tombol melayang "Bagian" yang selalu ada saat scroll.
 * Bagian yang sedang dibaca disorot (scroll-spy). Bagian yang tidak ada di halaman tidak ditampilkan.
 */
export function SectionNav({ items }: { items: NavItem[] }) {
  const [present, setPresent] = useState<NavItem[]>(items);
  const [active, setActive] = useState<string>(items[0]?.id ?? "");
  const [open, setOpen] = useState(false);
  const ticking = useRef(false);

  // hanya bagian yang benar-benar ada di halaman
  useEffect(() => {
    setPresent(items.filter((it) => document.getElementById(it.id)));
  }, [items]);

  const update = useCallback(() => {
    const line = offset() + 24;
    let cur = present[0]?.id ?? "";
    for (const it of present) {
      const el = document.getElementById(it.id);
      if (el && el.getBoundingClientRect().top <= line) cur = it.id;
    }
    // di dasar halaman, bagian terakhir tidak bisa naik ke atas layar, jadi anggap aktif
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4 && present.length) cur = present[present.length - 1].id;
    setActive(cur);
  }, [present]);

  useEffect(() => {
    const onScroll = () => {
      if (ticking.current) return;
      ticking.current = true;
      requestAnimationFrame(() => {
        ticking.current = false;
        update();
      });
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [update]);

  // tutup panel dengan Escape atau klik di luar
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".nav-fab")) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  const jump = (id: string) => {
    setOpen(false);
    goTo(id);
  };

  return (
    <>
      <nav className="section-nav" aria-label="Loncat ke bagian">
        {present.map((it) => (
          <a
            key={it.id}
            href={`#${it.id}`}
            data-on={active === it.id}
            onClick={(e) => {
              e.preventDefault();
              jump(it.id);
            }}
          >
            {it.label}
          </a>
        ))}
      </nav>

      <div className="nav-fab">
        {open ? (
          <div className="nav-panel" role="menu">
            {present.map((it) => (
              <button key={it.id} type="button" role="menuitem" data-on={active === it.id} onClick={() => jump(it.id)}>
                {it.label}
              </button>
            ))}
            <button type="button" role="menuitem" className="nav-top" onClick={() => { setOpen(false); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
              ↑ Ke atas
            </button>
          </div>
        ) : null}
        <button type="button" className="nav-fab-btn" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((v) => !v)}>
          ☰ Bagian
        </button>
      </div>
    </>
  );
}
