import axios from "axios";

export const api = axios.create({
  baseURL: "/api",

  timeout: import.meta.env.PROD ? 90000 : 8000,

  withCredentials: true,
});

api.interceptors.response.use(response => {
  if (
    response.status !== 204 &&
    !response.headers["content-type"]?.includes(
      "application/json"
    )
  ) {
    throw new Error(
      "Expected JSON from the API. Check /api/health and retry."
    );
  }

  return response;
});