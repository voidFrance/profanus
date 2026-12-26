"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { csrfHeaders } from "../csrf";

interface DeleteApiBody {
  code?: string;
  message?: string;
}

function deleteErrorMessage(body: DeleteApiBody | null): string {
  switch (body?.code) {
    case "conflict":
      return body.message ?? "Este alvo não pode ser removido porque possui histórico vinculado.";
    case "unauthorized":
      return "Sessão expirada. Entre novamente para remover o alvo.";
    case "forbidden":
      return body.message ?? "Somente administradores podem remover este alvo.";
    case "not_found":
      return "Este alvo não existe mais nesta organização.";
    case "rate_limited":
      return "Muitas tentativas seguidas. Tente novamente mais tarde.";
    default:
      return "Não foi possível remover o alvo agora. Tente novamente.";
  }
}

export function DeleteAssetDialog({
  asset,
  open,
  onClose,
  onDeleted,
}: {
  asset: { id: string; value: string } | null;
  open: boolean;
  onClose: () => void;
  onDeleted?: (id: string) => void;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClose = () => {
    if (deleting) return;
    setError(null);
    onClose();
  };

  const handleConfirm = async () => {
    if (!asset || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      const response = await fetch(`/api/assets/${encodeURIComponent(asset.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
        headers: {
          ...csrfHeaders(),
        },
      });
      const body = (await response.json().catch(() => null)) as DeleteApiBody | null;
      if (!response.ok) {
        setError(deleteErrorMessage(body));
        return;
      }
      const removedId = asset.id;
      setError(null);
      onClose();
      if (onDeleted) {
        onDeleted(removedId);
      } else {
        router.push("/assets");
        router.refresh();
      }
    } catch {
      setError("Sem conexão com o servidor. Verifique a rede e tente novamente.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={open && asset !== null} onClose={handleClose} title="Remover alvo">
      <div className="space-y-4">
        <p className="text-body text-alabaster-300">
          Tem certeza que deseja remover{" "}
          <code className="break-all font-mono text-alabaster-100">{asset?.value}</code>?
          Apenas alvos sem varreduras, solicitações ativas ou autorizações assinadas podem ser
          excluídos (o histórico de auditoria é preservado).
        </p>

        {error ? (
          <p
            role="alert"
            className="border border-sev-critical/50 bg-void-950 px-3 py-2 text-micro text-sev-critical"
          >
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-2 border-t border-void-700 pt-4">
          <Button variant="ghost" onClick={handleClose} disabled={deleting}>
            Cancelar
          </Button>
          <Button
            variant="outline"
            onClick={() => void handleConfirm()}
            loading={deleting}
            className="border-sev-critical/60 text-sev-critical hover-fine:not-disabled:border-sev-critical"
          >
            Remover alvo
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export function DeleteAssetButton({
  assetId,
  value,
}: {
  assetId: string;
  value: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="outline"
        size="md"
        onClick={() => setOpen(true)}
        className="border-void-700 text-alabaster-300 hover-fine:not-disabled:border-sev-critical hover-fine:not-disabled:text-sev-critical"
      >
        Remover alvo
      </Button>
      <DeleteAssetDialog
        asset={{ id: assetId, value }}
        open={open}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
