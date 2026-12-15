import React, { useEffect, useState } from "react";
import { Download, FileText, Loader2 } from "lucide-react";
import { fetchAuthenticatedBlobUrl } from "../utils/apiClient";

interface AuthMediaProps {
  url: string;
  authToken: string;
  type: "image" | "video" | "audio" | "file";
  fileName?: string;
  alt?: string;
}

const blobCache = new Map<string, string>();

export const AuthMedia: React.FC<AuthMediaProps> = ({
  url,
  authToken,
  type,
  fileName,
  alt = "Shared attachment",
}) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(() => blobCache.get(url) || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!url) return;
    if (url.startsWith("data:") || url.startsWith("blob:")) {
      setObjectUrl(url);
      return;
    }
    const cached = blobCache.get(url);
    if (cached) {
      setObjectUrl(cached);
      return;
    }

    let cancelled = false;
    fetchAuthenticatedBlobUrl(url, authToken)
      .then((resolved) => {
        blobCache.set(url, resolved);
        if (!cancelled) setObjectUrl(resolved);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [url, authToken]);

  if (failed) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
        <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Media unavailable</span>
      </div>
    );
  }

  if (!objectUrl) {
    return (
      <div className="flex h-24 w-48 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-500">
        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
        <span>Loading media...</span>
      </div>
    );
  }

  if (type === "image") {
    return (
      <img
        src={objectUrl}
        alt={alt}
        referrerPolicy="no-referrer"
        className="max-h-72 w-full rounded-lg object-cover"
      />
    );
  }

  if (type === "video") {
    return (
      <video
        src={objectUrl}
        controls
        preload="metadata"
        className="max-h-72 w-full rounded-lg bg-black"
      />
    );
  }

  if (type === "audio") {
    return (
      <audio
        src={objectUrl}
        controls
        preload="metadata"
        className="h-10 w-60 max-w-full"
      />
    );
  }

  return (
    <a
      href={objectUrl}
      download={fileName || "attachment"}
      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800"
    >
      <FileText className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
      <span className="max-w-[180px] truncate">{fileName || "Download file"}</span>
      <Download className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
    </a>
  );
};
