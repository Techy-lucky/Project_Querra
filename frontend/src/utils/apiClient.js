const RAW_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000";
const API_BASE_URL = RAW_BASE_URL.replace(/\/+$/, "");

function extractErrorMessage(data, fallbackMessage) {
  if (!data) {
    return fallbackMessage;
  }
  if (typeof data.detail === "string") {
    return data.detail;
  }
  if (Array.isArray(data.detail) && data.detail.length > 0) {
    const firstMsg = data.detail[0].msg || fallbackMessage;
    return firstMsg.replace(/^Value error,\s*/i, "");
  }
  return data.message || fallbackMessage;
}

export async function apiRequest(endpoint, options = {}) {
  const { method = "GET", body = null, token = null } = options;

  const headers = {
    "Content-Type": "application/json",
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(
      "Cannot reach the server. Please make sure the FastAPI backend is running."
    );
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    throw new Error(
      extractErrorMessage(data, "Something went wrong. Please try again.")
    );
  }

  return data;
}