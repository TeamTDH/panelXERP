"use client";

import React, { useEffect, useState } from "react";

import { ErrorState } from "@/kernel/core/components/ui/ErrorState";
import { LoadingState } from "@/kernel/core/components/ui/LoadingState";

export interface PdfPreviewFrameProps {
  /** The PDF fetched with the app's api (a bare `<iframe src>` would carry no token). */
  data: Blob | undefined;
  isError: boolean;
  isPending: boolean;
  onRetry: () => void;
  frameTitle: string;
  errorText: string;
}

/** A PDF blob in a frame, with loading and error states; the blob URL is revoked with it. */
export function PdfPreviewFrame({
  data,
  isError,
  isPending,
  onRetry,
  frameTitle,
  errorText,
}: PdfPreviewFrameProps) {
  // The blob URL lives only as long as the blob it points at: revoked when a newer file
  // replaces it and when the frame goes away.
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!data) {
      // A revoked URL must not stay in state. One disable covers the effect: the rule reports once.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(data);
    // The URL is an external resource tied to the blob, so it is created and revoked together.
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [data]);

  if (isError) {
    return <ErrorState message={errorText} onRetry={onRetry} bordered />;
  }
  if (isPending || !url) return <LoadingState variant="list" />;
  return (
    <iframe
      src={url}
      title={frameTitle}
      className="h-[80vh] w-full rounded-lg border border-border bg-surface-primary"
    />
  );
}

export default PdfPreviewFrame;
