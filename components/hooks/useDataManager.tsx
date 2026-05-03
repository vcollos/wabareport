import { useState, useCallback } from 'react';
import { toast } from "sonner";
import {
  parseCSV,
  autoMap,
  normalizeDate,
  parseCount,
  type ColumnMapping,
  type ParsedCSV,
} from "./csvParser";

export interface DailyMetric {
  date: string;
  metric: string;
  count: number;
}

export interface PendingImport {
  parsed: ParsedCSV;
  suggested: Partial<ColumnMapping>;
}

export interface FinancialSettings {
  dollarRate: number;
  iofRate: number;
  nfRate: number;
  baseCostUSD: number; // custo por mensagem em USD
}

export interface CostBreakdown {
  messagesDelivered: number;
  costUSD: number;
  dollarRate: number;
  costBRL: number;
  iofRate: number;
  costWithIOF: number;
  nfRate: number;
  finalCost: number;
}

const defaultSettings: FinancialSettings = {
  dollarRate: 5.56,
  iofRate: 3.5,
  nfRate: 16,
  baseCostUSD: 0.01
};

const defaultMetrics: DailyMetric[] = [
  { date: "2025-07-21", metric: "Mensagens lidas", count: 4 },
  { date: "2025-07-20", metric: "Mensagens entregues", count: 2 },
  { date: "2025-07-20", metric: "Mensagens lidas", count: 13 },
  { date: "2025-07-19", metric: "Mensagens entregues", count: 1 }
];

export function useDataManager() {
  const [dailyMetrics, setDailyMetrics] = useState<DailyMetric[]>(defaultMetrics);
  const [financialSettings, setFinancialSettings] = useState<FinancialSettings>(defaultSettings);
  const [isImporting, setIsImporting] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);

  // Calcular breakdown de custos baseado nas configurações atuais
  const calculateCostBreakdown = useCallback((): CostBreakdown => {
    const messagesDelivered = dailyMetrics
      .filter(m => m.metric === "Mensagens entregues")
      .reduce((sum, m) => sum + m.count, 0);

    const costUSD = messagesDelivered * financialSettings.baseCostUSD;
    const costBRL = costUSD * financialSettings.dollarRate;
    const costWithIOF = costBRL * (1 + financialSettings.iofRate / 100);
    const finalCost = costWithIOF * (1 + financialSettings.nfRate / 100);

    return {
      messagesDelivered,
      costUSD,
      dollarRate: financialSettings.dollarRate,
      costBRL,
      iofRate: financialSettings.iofRate,
      costWithIOF,
      nfRate: financialSettings.nfRate,
      finalCost
    };
  }, [dailyMetrics, financialSettings]);

  const applyMapping = useCallback((parsed: ParsedCSV, mapping: ColumnMapping) => {
    const { dateIndex, countIndex, metricIndex, fixedMetricLabel } = mapping;
    const newMetrics: DailyMetric[] = [];

    for (const values of parsed.rows) {
      const rawDate = values[dateIndex];
      const rawCount = values[countIndex];
      const date = rawDate ? normalizeDate(rawDate) : null;
      const count = rawCount != null ? parseCount(rawCount) : null;

      let metric: string | null = null;
      if (metricIndex != null && metricIndex >= 0) {
        const direct = values[metricIndex]?.trim();
        if (direct) metric = direct;
      }
      if (!metric && fixedMetricLabel) metric = fixedMetricLabel;

      if (date && metric && count != null && !isNaN(count)) {
        newMetrics.push({ date, metric, count: Math.round(count) });
      }
    }

    if (newMetrics.length === 0) {
      toast.error("Nenhum registro válido encontrado com o mapeamento informado");
      return false;
    }

    setDailyMetrics(newMetrics);
    setPendingImport(null);
    toast.success(`${newMetrics.length} registros importados com sucesso!`);
    return true;
  }, []);

  const importCSV = useCallback(async (file: File) => {
    setIsImporting(true);
    try {
      const text = await file.text();
      const parsed = parseCSV(text);

      if (parsed.rows.length === 0) {
        throw new Error("CSV não contém linhas de dados");
      }

      const suggested = autoMap(parsed.headers);
      const hasAllRequired =
        suggested.dateIndex != null &&
        suggested.countIndex != null &&
        suggested.metricIndex != null;

      if (hasAllRequired) {
        applyMapping(parsed, suggested as ColumnMapping);
      } else {
        // Open mapping dialog for the user to confirm/complete columns.
        setPendingImport({ parsed, suggested });
        toast.info("Confirme o mapeamento das colunas para concluir a importação");
      }
    } catch (error) {
      console.error("Erro ao importar CSV:", error);
      toast.error(`Erro ao importar CSV: ${error instanceof Error ? error.message : "Erro desconhecido"}`);
    } finally {
      setIsImporting(false);
    }
  }, [applyMapping]);

  const confirmMapping = useCallback((mapping: ColumnMapping) => {
    if (!pendingImport) return;
    applyMapping(pendingImport.parsed, mapping);
  }, [pendingImport, applyMapping]);

  const cancelMapping = useCallback(() => setPendingImport(null), []);

  // Atualizar configurações financeiras
  const updateFinancialSettings = useCallback((newSettings: Partial<FinancialSettings>) => {
    setFinancialSettings(prev => ({ ...prev, ...newSettings }));
  }, []);

  // Resetar dados para padrão
  const resetToDefault = useCallback(() => {
    setDailyMetrics(defaultMetrics);
    setFinancialSettings(defaultSettings);
    toast.success('Dados resetados para valores padrão');
  }, []);

  return {
    dailyMetrics,
    financialSettings,
    costBreakdown: calculateCostBreakdown(),
    isImporting,
    importCSV,
    pendingImport,
    confirmMapping,
    cancelMapping,
    updateFinancialSettings,
    resetToDefault
  };
}