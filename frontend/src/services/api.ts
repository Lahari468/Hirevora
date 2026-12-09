import axios, { AxiosInstance, AxiosError, InternalAxiosRequestConfig } from "axios";
import { ApiResponse } from "../types/index.js";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
const API_TIMEOUT = import.meta.env.VITE_API_TIMEOUT 
  ? parseInt(import.meta.env.VITE_API_TIMEOUT, 10)
  : 30000;

export const apiClient: AxiosInstance = axios.create({
  baseURL: API_URL,
  timeout: API_TIMEOUT,
  headers: {
    "Content-Type": "application/json",
  },
  withCredentials: true,
});

apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = localStorage.getItem("accessToken");
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    if (config.data instanceof FormData && config.headers) {
      // Clear default application/json and prevent Axios from falling back to
      // application/x-www-form-urlencoded so the browser sets multipart/form-data + boundary.
      if (typeof config.headers.setContentType === "function") {
        config.headers.setContentType(false);
      } else {
        (config.headers as Record<string, unknown>)["Content-Type"] = false;
      }
    }
    return config;
  },
  (error: unknown) => {
    return Promise.reject(error);
  }
);

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

const SKIP_REFRESH_PATHS = ["/api/auth/login", "/api/auth/register", "/api/auth/refresh"];

let refreshPromise: Promise<string> | null = null;

async function refreshAccessToken(): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = axios
      .post<ApiResponse<{ accessToken: string }>>(
        `${API_URL}/api/auth/refresh`,
        undefined,
        {
          withCredentials: true,
          timeout: API_TIMEOUT,
          headers: { "Content-Type": "application/json" },
        }
      )
      .then((res) => {
        const newToken = res.data?.data?.accessToken;
        if (!res.data?.success || !newToken) {
          throw new Error("Unable to refresh access token");
        }
        localStorage.setItem("accessToken", newToken);
        return newToken;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
}

function clearAuthAndRedirect(): void {
  localStorage.removeItem("accessToken");
  localStorage.removeItem("refreshToken");
  if (typeof window !== "undefined" && window.location.pathname !== "/login") {
    window.location.href = "/login";
  }
}

apiClient.interceptors.response.use(
  (response) => {
    return response.data;
  },
  async (error: unknown) => {
    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError<ApiResponse>;
      const originalRequest = axiosError.config as RetryableRequestConfig | undefined;
      const requestUrl = originalRequest?.url ?? "";
      const shouldSkipRefresh = SKIP_REFRESH_PATHS.some((p) => requestUrl.includes(p));

      if (
        axiosError.response?.status === 401 &&
        originalRequest &&
        !originalRequest._retry &&
        !shouldSkipRefresh
      ) {
        originalRequest._retry = true;
        try {
          const newToken = await refreshAccessToken();
          if (originalRequest.headers) {
            originalRequest.headers.Authorization = `Bearer ${newToken}`;
          }
          return await apiClient.request(originalRequest);
        } catch (refreshError) {
          clearAuthAndRedirect();
          if (axios.isAxiosError(refreshError) && refreshError.response?.data) {
            return Promise.reject(refreshError.response.data);
          }
          return Promise.reject(refreshError);
        }
      }

      if (axiosError.response?.status === 401 && !shouldSkipRefresh) {
        clearAuthAndRedirect();
      }

      const apiError = axiosError.response?.data as ApiResponse | undefined;
      if (apiError) {
        return Promise.reject(apiError);
      }

      return Promise.reject({
        success: false,
        message: axiosError.message,
        error: {
          code: "REQUEST_ERROR",
          message: axiosError.message,
        },
      } as ApiResponse);
    }

    return Promise.reject(error);
  }
);

export const apiUtils = {
  get: <T = unknown>(
    url: string,
    config?: Record<string, unknown>
  ): Promise<ApiResponse<T>> => {
    return apiClient.get<ApiResponse<T>>(url, config) as unknown as Promise<ApiResponse<T>>;
  },

  post: <T = unknown>(
    url: string,
    data?: unknown,
    config?: Record<string, unknown>
  ): Promise<ApiResponse<T>> => {
    return apiClient.post<ApiResponse<T>>(url, data, config) as unknown as Promise<ApiResponse<T>>;
  },

  patch: <T = unknown>(
    url: string,
    data?: unknown,
    config?: Record<string, unknown>
  ): Promise<ApiResponse<T>> => {
    return apiClient.patch<ApiResponse<T>>(url, data, config) as unknown as Promise<ApiResponse<T>>;
  },

  put: <T = unknown>(
    url: string,
    data?: unknown,
    config?: Record<string, unknown>
  ): Promise<ApiResponse<T>> => {
    return apiClient.put<ApiResponse<T>>(url, data, config) as unknown as Promise<ApiResponse<T>>;
  },

  delete: <T = unknown>(
    url: string,
    config?: Record<string, unknown>
  ): Promise<ApiResponse<T>> => {
    return apiClient.delete<ApiResponse<T>>(url, config) as unknown as Promise<ApiResponse<T>>;
  },
};

export default apiClient;