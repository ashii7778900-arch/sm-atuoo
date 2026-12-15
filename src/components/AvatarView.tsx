import React, { useEffect, useState } from "react";
import { Hash, Users } from "lucide-react";
import { fetchAuthenticatedBlobUrl } from "../utils/apiClient";

const blobCache = new Map<string, string>();

interface AvatarViewProps {
  authToken?: string | null;
  dpUrl?: string;
  name: string;
  color?: string;
  sizeClass?: string;
  textClass?: string;
  kind?: "direct" | "group" | "public";
}

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const AuthImageBanner: React.FC<{
  authToken?: string | null;
  url?: string;
  alt: string;
  className?: string;
}> = ({ authToken, url, alt, className = "h-36 w-full object-cover" }) => {
  const [src, setSrc] = useState<string | null>(() =>
    url && blobCache.has(url) ? blobCache.get(url)! : null
  );

  useEffect(() => {
    if (!url || !authToken) {
      setSrc(null);
      return;
    }
    if (blobCache.has(url)) {
      setSrc(blobCache.get(url)!);
      return;
    }
    let active = true;
    fetchAuthenticatedBlobUrl(url, authToken)
      .then((objectUrl) => {
        blobCache.set(url, objectUrl);
        if (active) setSrc(objectUrl);
      })
      .catch(() => {
        if (active) setSrc(null);
      });
    return () => {
      active = false;
    };
  }, [url, authToken]);

  if (!src) return null;
  return <img src={src} alt={alt} referrerPolicy="no-referrer" className={className} />;
};

export const AvatarView: React.FC<AvatarViewProps> = ({
  authToken,
  dpUrl,
  name,
  color = "#0369A1",
  sizeClass = "h-11 w-11",
  textClass = "text-sm",
  kind = "direct",
}) => {
  const [imgSrc, setImgSrc] = useState<string | null>(() =>
    dpUrl && blobCache.has(dpUrl) ? blobCache.get(dpUrl)! : null
  );

  useEffect(() => {
    if (!dpUrl || !authToken) {
      setImgSrc(null);
      return;
    }
    if (blobCache.has(dpUrl)) {
      setImgSrc(blobCache.get(dpUrl)!);
      return;
    }
    let active = true;
    fetchAuthenticatedBlobUrl(dpUrl, authToken)
      .then((objectUrl) => {
        blobCache.set(dpUrl, objectUrl);
        if (active) setImgSrc(objectUrl);
      })
      .catch(() => {
        if (active) setImgSrc(null);
      });
    return () => {
      active = false;
    };
  }, [dpUrl, authToken]);

  if (imgSrc) {
    return (
      <img
        src={imgSrc}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${sizeClass} shrink-0 rounded-full object-cover border border-black/10`}
      />
    );
  }

  return (
    <div
      className={`flex ${sizeClass} shrink-0 items-center justify-center rounded-full font-bold text-white ${textClass}`}
      style={{ backgroundColor: color || "var(--brand-primary)" }}
    >
      {kind === "public" ? (
        <Hash className="h-5 w-5" aria-hidden="true" />
      ) : kind === "group" ? (
        <Users className="h-5 w-5" aria-hidden="true" />
      ) : (
        initialsFromName(name)
      )}
    </div>
  );
};
