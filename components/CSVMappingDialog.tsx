import { useState, useEffect, useMemo } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";
import { Label } from "./ui/label";
import { Input } from "./ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import type { ColumnMapping, ParsedCSV } from "./hooks/csvParser";
import type { PendingImport } from "./hooks/useDataManager";

interface Props {
  pending: PendingImport | null;
  onConfirm: (mapping: ColumnMapping) => void;
  onCancel: () => void;
}

const NONE = "__none__";

export function CSVMappingDialog({ pending, onConfirm, onCancel }: Props) {
  const headers = pending?.parsed.headers ?? [];
  const previewRows = useMemo(
    () => (pending?.parsed.rows ?? []).slice(0, 3),
    [pending],
  );

  const [dateIdx, setDateIdx] = useState<string>("");
  const [countIdx, setCountIdx] = useState<string>("");
  const [metricIdx, setMetricIdx] = useState<string>(NONE);
  const [fixedLabel, setFixedLabel] = useState<string>("Mensagens entregues");

  useEffect(() => {
    if (!pending) return;
    const s = pending.suggested;
    setDateIdx(s.dateIndex != null ? String(s.dateIndex) : "");
    setCountIdx(s.countIndex != null ? String(s.countIndex) : "");
    setMetricIdx(s.metricIndex != null ? String(s.metricIndex) : NONE);
  }, [pending]);

  if (!pending) return null;

  const isOpen = pending != null;
  const metricSelected = metricIdx !== NONE;
  const canConfirm =
    dateIdx !== "" &&
    countIdx !== "" &&
    (metricSelected || fixedLabel.trim().length > 0);

  const handleConfirm = () => {
    if (!canConfirm) return;
    onConfirm({
      dateIndex: Number(dateIdx),
      countIndex: Number(countIdx),
      metricIndex: metricSelected ? Number(metricIdx) : null,
      fixedMetricLabel: metricSelected ? undefined : fixedLabel.trim(),
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onCancel(); }}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Mapear colunas do CSV</DialogTitle>
          <DialogDescription>
            Não foi possível detectar todas as colunas automaticamente.
            Selecione qual coluna corresponde a cada campo.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Data</Label>
              <Select value={dateIdx} onValueChange={setDateIdx}>
                <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>
                  {headers.map((h, i) => (
                    <SelectItem key={i} value={String(i)}>{h || `Coluna ${i + 1}`}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Contagem (volume)</Label>
              <Select value={countIdx} onValueChange={setCountIdx}>
                <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>
                  {headers.map((h, i) => (
                    <SelectItem key={i} value={String(i)}>{h || `Coluna ${i + 1}`}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Métrica (opcional)</Label>
              <Select value={metricIdx} onValueChange={setMetricIdx}>
                <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>— Sem coluna (usar rótulo fixo) —</SelectItem>
                  {headers.map((h, i) => (
                    <SelectItem key={i} value={String(i)}>{h || `Coluna ${i + 1}`}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {!metricSelected && (
            <div className="space-y-2">
              <Label htmlFor="fixed-label">Rótulo da métrica para todas as linhas</Label>
              <Input
                id="fixed-label"
                value={fixedLabel}
                onChange={(e) => setFixedLabel(e.target.value)}
                placeholder="ex: Mensagens entregues"
              />
              <p className="text-xs text-muted-foreground">
                Use isto quando o CSV não tem uma coluna de métrica (ex.: relatório PMP da Meta).
                Para que o cálculo de custos funcione, use exatamente <code>Mensagens entregues</code>.
              </p>
            </div>
          )}

          {previewRows.length > 0 && (
            <div className="space-y-2">
              <Label>Pré-visualização</Label>
              <div className="overflow-x-auto rounded border">
                <table className="w-full text-xs">
                  <thead className="bg-muted">
                    <tr>{headers.map((h, i) => (
                      <th key={i} className="text-left p-2 border-b">{h || `Col ${i + 1}`}</th>
                    ))}</tr>
                  </thead>
                  <tbody>
                    {previewRows.map((row, ri) => (
                      <tr key={ri}>{headers.map((_, ci) => (
                        <td key={ci} className="p-2 border-b">{row[ci] ?? ""}</td>
                      ))}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onCancel}>Cancelar</Button>
            <Button onClick={handleConfirm} disabled={!canConfirm}>Importar</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
