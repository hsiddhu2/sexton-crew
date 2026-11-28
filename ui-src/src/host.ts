import { useAppApi } from "@kirocrew/app-sdk";
import type { Transport } from "./api";

// The host's transport: it carries the owner's dashboard session to the gateway, which signs and forwards to the Writer.
export function useTransport(): Transport {
  return useAppApi() as Transport;
}
