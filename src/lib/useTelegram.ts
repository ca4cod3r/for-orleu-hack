import { useEffect, useState } from "react";
import { api } from "./api";

export function useTelegram() {
  const [tg, setTg] = useState<{ enabled: boolean; username: string } | null>(null);
  useEffect(() => {
    api.health().then((h) => setTg(h.telegram)).catch(() => {});
  }, []);
  return tg;
}
