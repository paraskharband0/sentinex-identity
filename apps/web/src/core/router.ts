import { useCallback, useEffect, useState } from "react";

export type RoutePath =
  | "/"
  | "/enroll"
  | "/verify"
  | "/forensics"
  | "/history"
  | "/technology";

const VALID_ROUTES: RoutePath[] = [
  "/",
  "/enroll",
  "/verify",
  "/forensics",
  "/history",
  "/technology",
];

function normalizePath(raw: string): RoutePath {
  return VALID_ROUTES.includes(raw as RoutePath) ? (raw as RoutePath) : "/";
}

export function useRouter() {
  const [path, setPath] = useState<RoutePath>(() =>
    normalizePath(window.location.pathname)
  );

  useEffect(() => {
    const onPop = () => setPath(normalizePath(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = useCallback((to: RoutePath) => {
    if (window.location.pathname !== to) {
      window.history.pushState({}, "", to);
      setPath(to);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  return { path, navigate };
}
