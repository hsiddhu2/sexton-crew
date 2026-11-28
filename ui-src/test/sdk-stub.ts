// Stand-in for the host SDK in tests. The real one is provided by the Crew dashboard at run time.
export function useAppApi() {
  return {
    raw: () => Promise.reject(Object.assign(new Error("no host in tests"), { status: 0 })),
  };
}
