import { useEffect, useState, useCallback } from "react";

export function useWorkspaceHistory(id: string | null) {
  const [revision, refresh] = useState(0);
  const checkpoint = useCallback(() => {
    if (id) void window.entityAPI.history(id, 0).catch((e) => alert(e.message));
  }, [id]);
  useEffect(() => {
    let busy = false;
    const onKey = async (e: KeyboardEvent) => {
      if (
        !id ||
        !(e.ctrlKey || e.metaKey) ||
        (e.target as HTMLElement)?.closest?.(
          "input,textarea,select,[contenteditable]",
        )
      )
        return;
      const key = e.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      e.preventDefault();
      if (busy) return;
      busy = true;
      try {
        window.dispatchEvent(new Event("pmg-flush"));
        if (
          await window.entityAPI.history(id, key === "y" || e.shiftKey ? 1 : -1)
        )
          refresh((v) => v + 1);
      } catch (error) {
        alert(String(error));
      } finally {
        busy = false;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [id]);
  return { revision, checkpoint };
}
