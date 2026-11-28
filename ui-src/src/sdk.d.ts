// The host SDK is provided by the Crew dashboard at run time and is not on npm. This names the one function the page uses.
declare module "@kirocrew/app-sdk" {
  export function useAppApi(): { raw(path: string, init?: RequestInit): Promise<Response> };
}
