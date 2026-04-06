import { useEffect, useMemo, useState } from 'react';
import { Activity, BarChart3, Loader2, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import { GlassCard } from '@/components/GlassCard';
import { cn } from '@/lib/utils';
import {
  getMlFeatureImportance,
  getMlPrediction,
  runMlWhatIfSimulation,
  type MlFeatureImportanceItem,
  type MlPredictionInput,
  type MlPredictionResponse,
  type PredictionRecord,
  type WhatIfSimulationResponse,
} from '@/lib/api';

interface MLPredictionInsightsProps {
  selectedPrediction: PredictionRecord | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function deriveDefaultState(selectedPrediction: PredictionRecord | null): MlPredictionInput {
  const glucose = selectedPrediction?.input.glucose ?? 110;
  const insulin = selectedPrediction?.input.insulin?.dosage ?? 4;
  const carbs = 30;
  const meal_gap = selectedPrediction?.input.mealHoursAgo ?? 3;
  const insulin_gap = selectedPrediction?.input.insulin?.hoursAgo ?? 4;
  const activity_level = selectedPrediction?.input.activity
    ? clamp(Math.round(selectedPrediction.input.activity.duration / 30), 0, 5)
    : 1;

  const prediction30 = selectedPrediction?.result.predictions?.find((p) => p.minutes === 30)?.glucose;
  const glucose_trend =
    typeof prediction30 === 'number' ? clamp(prediction30 - glucose, -50, 50) : -2;

  return {
    glucose,
    insulin,
    carbs,
    glucose_trend,
    meal_gap,
    insulin_gap,
    activity_level,
  };
}

function RiskPill({ level }: { level: 'LOW' | 'MEDIUM' | 'HIGH' }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold',
        level === 'HIGH' && 'border-destructive/50 bg-destructive/10 text-destructive',
        level === 'MEDIUM' && 'border-warning/50 bg-warning/10 text-warning',
        level === 'LOW' && 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
      )}
    >
      {level}
    </span>
  );
}

export function MLPredictionInsights({ selectedPrediction }: MLPredictionInsightsProps) {
  const [state, setState] = useState<MlPredictionInput>(deriveDefaultState(selectedPrediction));
  const [baseline, setBaseline] = useState<MlPredictionResponse | null>(null);
  const [simulation, setSimulation] = useState<WhatIfSimulationResponse | null>(null);
  const [featureImportance, setFeatureImportance] = useState<MlFeatureImportanceItem[]>([]);
  const [loadingPrediction, setLoadingPrediction] = useState(false);
  const [runningSimulation, setRunningSimulation] = useState(false);
  const [loadingFeatures, setLoadingFeatures] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [changes, setChanges] = useState<Record<string, number>>({
    carbs: 20,
    insulin: 4,
    activity_level: 2,
    meal_gap: 4,
  });

  useEffect(() => {
    setState(deriveDefaultState(selectedPrediction));
    setSimulation(null);
  }, [selectedPrediction]);

  useEffect(() => {
    let mounted = true;
    const loadFeatureImportance = async () => {
      setLoadingFeatures(true);
      try {
        const result = await getMlFeatureImportance();
        if (!mounted) return;
        setFeatureImportance(result.top_features ?? []);
      } catch (loadError) {
        if (!mounted) return;
        const message = loadError instanceof Error ? loadError.message : 'Failed to load feature importance.';
        setError(message);
      } finally {
        if (mounted) {
          setLoadingFeatures(false);
        }
      }
    };

    void loadFeatureImportance();

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    const loadBaseline = async () => {
      setLoadingPrediction(true);
      setError(null);
      try {
        const result = await getMlPrediction(state);
        if (!mounted) return;
        setBaseline(result);
      } catch (predictionError) {
        if (!mounted) return;
        const message = predictionError instanceof Error ? predictionError.message : 'Failed to load ML prediction.';
        setBaseline(null);
        setError(message);
      } finally {
        if (mounted) {
          setLoadingPrediction(false);
        }
      }
    };

    void loadBaseline();

    return () => {
      mounted = false;
    };
  }, [state]);

  const handleStateUpdate = (field: keyof MlPredictionInput, value: number) => {
    setState((prev) => ({ ...prev, [field]: value }));
  };

  const handleRunSimulation = async () => {
    setRunningSimulation(true);
    setError(null);
    try {
      const result = await runMlWhatIfSimulation({
        userState: state,
        parameterChanges: changes,
      });
      setSimulation(result);
    } catch (runError) {
      const message = runError instanceof Error ? runError.message : 'Failed to run what-if simulation.';
      setSimulation(null);
      setError(message);
    } finally {
      setRunningSimulation(false);
    }
  };

  const deltaClass = useMemo(() => {
    if (!simulation) return 'text-muted-foreground';
    return simulation.delta.glucose_change < 0 ? 'text-destructive' : 'text-emerald-400';
  }, [simulation]);

  return (
    <GlassCard className="mt-8">
      <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
        <Sparkles className="h-5 w-5 text-primary" /> ML Prediction Insights
      </h2>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="space-y-4">
          <div className="glass rounded-xl p-4 border border-border">
            <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" /> Predicted Glucose (Next 30 min)
            </h3>

            {loadingPrediction ? (
              <div className="text-sm text-muted-foreground flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" /> Running ML prediction...
              </div>
            ) : baseline ? (
              <div className="space-y-2">
                <p className="text-3xl font-bold">{baseline.predicted_glucose.toFixed(1)} mg/dL</p>
                <div className="flex items-center gap-2">
                  <RiskPill level={baseline.risk_level} />
                  <span className="text-xs text-muted-foreground">Risk score: {baseline.risk_score.toFixed(1)}</span>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Prediction unavailable.</p>
            )}
          </div>

          <div className="glass rounded-xl p-4 border border-border">
            <h3 className="text-sm font-semibold mb-3">Current State Inputs</h3>
            <div className="grid grid-cols-2 gap-3">
              {(Object.keys(state) as Array<keyof MlPredictionInput>).map((key) => (
                <label key={key} className="text-xs text-muted-foreground">
                  <span className="block mb-1">{key.replace('_', ' ')}</span>
                  <input
                    type="number"
                    step="0.1"
                    value={state[key]}
                    onChange={(event) => handleStateUpdate(key, Number(event.target.value))}
                    className="w-full rounded-lg border border-border bg-background/40 px-2 py-1.5 text-sm text-foreground"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="glass rounded-xl p-4 border border-border">
            <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" /> Top Feature Importance
            </h3>
            {loadingFeatures ? (
              <p className="text-sm text-muted-foreground">Loading feature importance...</p>
            ) : featureImportance.length === 0 ? (
              <p className="text-sm text-muted-foreground">No feature importance data available yet.</p>
            ) : (
              <div className="space-y-2">
                {featureImportance.map((item) => (
                  <div key={item.feature} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span>{item.feature}</span>
                      <span>{(item.importance * 100).toFixed(1)}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div className="h-full bg-primary" style={{ width: `${Math.max(item.importance * 100, 2)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="glass rounded-xl p-4 border border-border">
            <h3 className="text-sm font-semibold mb-3">What-If Scenario Changes</h3>
            <div className="grid grid-cols-2 gap-3 mb-3">
              {(Object.keys(changes) as string[]).map((key) => (
                <label key={key} className="text-xs text-muted-foreground">
                  <span className="block mb-1">{String(key).replace('_', ' ')}</span>
                  <input
                    type="number"
                    step="0.1"
                    value={changes[key] ?? 0}
                    onChange={(event) =>
                      setChanges((prev) => ({
                        ...prev,
                        [key]: Number(event.target.value),
                      }))
                    }
                    className="w-full rounded-lg border border-border bg-background/40 px-2 py-1.5 text-sm text-foreground"
                  />
                </label>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void handleRunSimulation()}
              disabled={runningSimulation}
              className={cn(
                'inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium transition-colors',
                runningSimulation
                  ? 'opacity-60 cursor-not-allowed'
                  : 'hover:bg-primary/10 hover:border-primary/50'
              )}
            >
              {runningSimulation ? <Loader2 className="h-4 w-4 animate-spin" /> : <Activity className="h-4 w-4" />}
              {runningSimulation ? 'Simulating...' : 'Run What-If Simulation'}
            </button>
          </div>
        </div>
      </div>

      {error && <p className="text-sm text-destructive mt-4">{error}</p>}

      {simulation && (
        <div className="glass rounded-xl p-4 border border-border mt-6">
          <h3 className="text-sm font-semibold mb-3">Before vs After (ML What-If)</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground mb-1">Before</p>
              <p className="text-xl font-semibold">{simulation.before.glucose.toFixed(1)} mg/dL</p>
              <RiskPill level={simulation.before.risk_level} />
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground mb-1">After</p>
              <p className="text-xl font-semibold">{simulation.after.glucose.toFixed(1)} mg/dL</p>
              <RiskPill level={simulation.after.risk_level} />
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground mb-1">Delta</p>
              <p className={cn('text-xl font-semibold flex items-center gap-2', deltaClass)}>
                {simulation.delta.glucose_change < 0 ? (
                  <TrendingDown className="h-4 w-4" />
                ) : (
                  <TrendingUp className="h-4 w-4" />
                )}
                {simulation.delta.glucose_change.toFixed(1)} mg/dL
              </p>
              <p className="text-xs text-muted-foreground">Risk change: {simulation.delta.risk_change.toFixed(1)}</p>
            </div>
          </div>
          <div className="mt-4 rounded-lg border border-border bg-background/30 p-3">
            <p className="text-xs text-muted-foreground mb-1">Groq AI Explanation (ML-enhanced)</p>
            <p className="text-sm leading-relaxed">{simulation.explanation}</p>
          </div>
        </div>
      )}
    </GlassCard>
  );
}
