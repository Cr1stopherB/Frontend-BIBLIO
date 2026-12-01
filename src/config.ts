// URL base del BFF (API Gateway -> Spring Boot BFF).
// Se reutiliza la misma variable de entorno que ya usa App.tsx para el catálogo.
// VITE_URL_BASE_BFF es un alias opcional para quienes prefieran ese nombre.
const ENV_BASE_URL =
  (import.meta.env.VITE_URL_BASE_BFF as string | undefined) ??
  (import.meta.env.VITE_API_URL as string | undefined);

export const API_BASE_URL =
  ENV_BASE_URL ?? "https://7vndo5ubd6.execute-api.us-east-1.amazonaws.com";
