import { useMemo } from "react";
import { createApi } from "./api";
import { useTransport } from "./host";
import { VigilPage } from "./components/vigil-page";

// The page the Crew dashboard mounts at /apps/sexton-vigil.
export default function SextonVigilPage() {
  const transport = useTransport();
  const api = useMemo(() => createApi(transport), [transport]);
  return <VigilPage api={api} />;
}
