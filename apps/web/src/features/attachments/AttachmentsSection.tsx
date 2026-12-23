import { useId, useRef, useState, type ChangeEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download,
  FileText,
  ImageIcon,
  LoaderCircle,
  Paperclip,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_OWNER,
  type AttachmentDto,
  type AttachmentListResponse,
  type AttachmentOwnerType,
} from '@finmate/contracts';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/features/goals/components/ConfirmDialog';
import { apiRequest, getApiErrorMessage } from '@/lib/api-client';

interface AttachmentsSectionProps {
  ownerType: AttachmentOwnerType;
  ownerId: string;
  onNotify: (message: string) => void;
}

const sizeFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

function formatSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${sizeFormat.format(Math.max(bytes / 1024, 0.1))} KB`
    : `${sizeFormat.format(bytes / (1024 * 1024))} MB`;
}

const MAX_SIZE_LABEL = formatSize(MAX_ATTACHMENT_BYTES);

/**
 * Private files of a transaction or an event (API §5.6, PRD D13): JPEG/PNG/WebP/PDF,
 * ≤ 5 MB each, ≤ 5 per item. Downloads go through the authenticated client.
 */
export function AttachmentsSection({ ownerType, ownerId, onNotify }: AttachmentsSectionProps) {
  const queryClient = useQueryClient();
  const headingId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const queryKey = ['attachments', ownerType, ownerId];
  const query = useQuery({
    queryKey,
    queryFn: () =>
      apiRequest<AttachmentListResponse>('/attachments', { query: { ownerType, ownerId } }),
  });
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AttachmentDto | null>(null);
  const items = query.data?.data ?? [];
  const full = items.length >= MAX_ATTACHMENTS_PER_OWNER;

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // lets the same file be picked again after an error
    if (!file) return;
    // Mirrors the server checks to skip a pointless upload; the server stays authoritative.
    if (!(ATTACHMENT_MIME_TYPES as readonly string[]).includes(file.type)) {
      setError('Chỉ hỗ trợ tệp JPEG, PNG, WebP hoặc PDF.');
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setError(`Tệp vượt quá giới hạn ${MAX_SIZE_LABEL}. Hãy chọn tệp nhỏ hơn.`);
      return;
    }
    const form = new FormData();
    form.append('ownerType', ownerType);
    form.append('ownerId', ownerId);
    form.append('file', file);
    setError(null);
    setUploading(true);
    try {
      await apiRequest<AttachmentDto>('/attachments', { method: 'POST', body: form });
      await queryClient.invalidateQueries({ queryKey });
      onNotify('Đã tải tệp lên.');
    } catch (uploadError) {
      setError(getApiErrorMessage(uploadError, 'Không thể tải tệp lên. Vui lòng thử lại.'));
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (attachment: AttachmentDto) => {
    setError(null);
    setBusyId(attachment.id);
    try {
      const blob = await apiRequest<Blob>(`/attachments/${attachment.id}`, {
        responseType: 'blob',
      });
      const href = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = href;
      link.download = attachment.originalName;
      document.body.append(link);
      link.click();
      link.remove();
      // Revoking in the same tick can cancel the download in some browsers.
      window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (downloadError) {
      setError(getApiErrorMessage(downloadError, 'Không thể tải tệp xuống. Vui lòng thử lại.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (attachment: AttachmentDto) => {
    setError(null);
    setBusyId(attachment.id);
    try {
      await apiRequest(`/attachments/${attachment.id}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey });
      onNotify('Đã xoá tệp đính kèm.');
    } catch (deleteError) {
      setError(getApiErrorMessage(deleteError, 'Không thể xoá tệp. Vui lòng thử lại.'));
    } finally {
      setBusyId(null);
      setPendingDelete(null);
    }
  };

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-card border border-border bg-card p-4 shadow-card sm:p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-info-bg text-info-text"
          >
            <Paperclip className="size-[18px]" strokeWidth={2} />
          </span>
          <h2 id={headingId} className="font-display text-[16px] font-bold text-navy-950">
            Tệp đính kèm
          </h2>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={uploading || full || !query.isSuccess}
          aria-describedby={hintId}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Upload className="size-4" aria-hidden="true" />
          )}
          {uploading ? 'Đang tải lên…' : 'Thêm tệp'}
        </Button>
        <input
          ref={inputRef}
          type="file"
          hidden
          accept={ATTACHMENT_MIME_TYPES.join(',')}
          aria-label="Chọn tệp đính kèm"
          onChange={(event) => void handleFile(event)}
        />
      </div>
      <p id={hintId} className="mt-2 text-[11.5px] text-text-secondary">
        {`JPEG, PNG, WebP hoặc PDF · tối đa ${MAX_SIZE_LABEL} mỗi tệp · ${items.length}/${MAX_ATTACHMENTS_PER_OWNER} tệp`}
        {full ? '. Đã đủ số tệp — xoá bớt một tệp để thêm tệp mới.' : ''}
      </p>

      {error ? (
        <AlertBanner tone="danger" role="alert" className="mt-3">
          {error}
        </AlertBanner>
      ) : null}

      {query.isPending ? (
        <p className="mt-3 text-[12.5px] text-text-secondary">Đang tải tệp đính kèm…</p>
      ) : query.isError ? (
        <AlertBanner tone="danger" className="mt-3">
          {getApiErrorMessage(query.error, 'Không thể tải danh sách tệp đính kèm.')}{' '}
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => void query.refetch()}
          >
            Thử lại
          </button>
        </AlertBanner>
      ) : items.length === 0 ? (
        <p className="mt-3 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3 py-3 text-[12px] text-text-secondary">
          Chưa có tệp nào. Bạn có thể đính kèm hoá đơn, biên lai hoặc ảnh chụp.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-3 py-2">
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-inner bg-surface-subtle text-text-secondary"
              >
                {item.mimeType === 'application/pdf' ? (
                  <FileText className="size-4" />
                ) : (
                  <ImageIcon className="size-4" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-navy-950">
                  {item.originalName}
                </span>
                <span className="text-[11.5px] text-text-tertiary">
                  {formatSize(item.sizeBytes)}
                </span>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Tải xuống ${item.originalName}`}
                disabled={busyId === item.id}
                onClick={() => void handleDownload(item)}
              >
                <Download className="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="text-danger-text hover:bg-danger-bg"
                aria-label={`Xoá ${item.originalName}`}
                disabled={busyId === item.id}
                onClick={() => setPendingDelete(item)}
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {pendingDelete ? (
        <ConfirmDialog
          title="Xoá tệp đính kèm?"
          description={`Tệp “${pendingDelete.originalName}” sẽ bị xoá khỏi mục này.`}
          confirmLabel="Xoá tệp"
          cancelLabel="Giữ lại"
          pending={busyId === pendingDelete.id}
          onConfirm={() => void handleDelete(pendingDelete)}
          onCancel={() => setPendingDelete(null)}
        />
      ) : null}
    </section>
  );
}
