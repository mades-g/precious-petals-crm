import { ArrowDownIcon, ArrowLeftIcon } from "@radix-ui/react-icons";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { pb } from "@/services/pb/client";

import styles from "./invoice-preview.module.css";

const A4_WIDTH_PX = 794;
const A4_HEIGHT_PX = 1123;

type Preview =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; html: string };

function requestInvoice(
  format: "preview" | "pdf",
  orderId: string,
  token: string,
  signal: AbortSignal,
) {
  return fetch(`${pb.baseUrl}/api/invoice/${format}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: token,
    },
    body: JSON.stringify({ orderId }),
    signal,
  });
}

function InvoiceDocument({ html }: { html: string }) {
  const paperArea = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const area = paperArea.current;
    if (!area) return;

    const measure = () => {
      if (area.clientWidth > 0) {
        setScale(Math.min(1, area.clientWidth / A4_WIDTH_PX));
      }
    };

    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, []);

  return (
    <section className={styles.viewer} aria-label="Invoice document">
      <div ref={paperArea}>
        <div
          className={styles.sheet}
          style={{ width: A4_WIDTH_PX * scale, height: A4_HEIGHT_PX * scale }}
        >
          <iframe
            className={styles.frame}
            title="Invoice preview"
            width={A4_WIDTH_PX}
            height={A4_HEIGHT_PX}
            style={{ transform: `scale(${scale})` }}
            srcDoc={html}
          />
        </div>
      </div>
    </section>
  );
}

function InvoicePreviewPage({
  orderId,
  token,
}: {
  orderId: string | null;
  token: string;
}) {
  const { state } = useLocation();
  const [preview, setPreview] = useState<Preview>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [downloadError, setDownloadError] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const download = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!orderId || !token) return;
    const request = new AbortController();

    void (async () => {
      try {
        const response = await requestInvoice("preview", orderId, token, request.signal);
        if (!response.ok) throw new Error("Invoice preview request failed");
        const html = await response.text();
        if (!html.trim()) throw new Error("Invoice preview was empty");
        if (!request.signal.aborted) setPreview({ status: "ready", html });
      } catch {
        if (!request.signal.aborted) setPreview({ status: "error" });
      }
    })();

    return () => request.abort();
  }, [orderId, token, attempt]);

  useEffect(() => () => download.current?.abort(), []);

  async function handleDownload() {
    if (!orderId || !token || download.current) return;

    const request = new AbortController();
    download.current = request;
    setDownloadError(false);
    setIsDownloading(true);

    try {
      const response = await requestInvoice("pdf", orderId, token, request.signal);
      if (!response.ok) throw new Error("Invoice download request failed");
      const blob = await response.blob();
      if (request.signal.aborted) return;

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "invoice.pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      if (!request.signal.aborted) setDownloadError(true);
    } finally {
      download.current = null;
      if (!request.signal.aborted) setIsDownloading(false);
    }
  }

  const canPreview = Boolean(orderId && token);

  return (
    <main className={styles.page} aria-labelledby="invoice-preview-heading" tabIndex={-1}>
      <Link
        className={styles.back}
        to={orderId ? `/order/${encodeURIComponent(orderId)}` : "/"}
        state={state}
      >
        <ArrowLeftIcon aria-hidden="true" />
        {orderId ? "Back to order" : "Back to orders"}
      </Link>
      <div className={styles.heading}>
        <h1 id="invoice-preview-heading">Invoice preview</h1>
        {canPreview && (
          <button
            type="button"
            className={styles.download}
            aria-disabled={isDownloading}
            onClick={handleDownload}
          >
            <ArrowDownIcon aria-hidden="true" />
            {isDownloading ? "Downloading PDF…" : "Download PDF"}
          </button>
        )}
      </div>

      {downloadError && (
        <p className={styles.downloadError} role="alert">
          Couldn’t download the PDF. Try downloading again.
        </p>
      )}

      <div>
        {!canPreview ? (
          <div className={styles.state}>
            {orderId ? "Sign in to view this invoice." : "Open an order to preview its invoice."}
          </div>
        ) : preview.status === "ready" ? (
          <InvoiceDocument html={preview.html} />
        ) : preview.status === "error" ? (
          <div className={styles.state}>
            <p role="alert">Couldn’t load the invoice preview.</p>
            <button
              type="button"
              className={styles.retry}
              onClick={() => {
                setPreview({ status: "loading" });
                setAttempt(attempt + 1);
              }}
            >
              Retry preview
            </button>
          </div>
        ) : (
          <p className={styles.state} role="status">Loading invoice preview…</p>
        )}
      </div>
    </main>
  );
}

export default function InvoicePreview() {
  const [searchParams] = useSearchParams();
  const orderId = searchParams.get("orderId");
  const token = pb.authStore.token;

  return <InvoicePreviewPage key={orderId} orderId={orderId} token={token} />;
}
