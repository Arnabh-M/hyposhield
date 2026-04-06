import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { updateProfile } from '@/lib/api';
import { toast } from '@/hooks/use-toast';

interface EditProfileFormProps {
  userId: string;
  initialData: Record<string, unknown>;
  onSuccess: () => void;
  onCancel: () => void;
}

const SYMPTOMS = ['Dizziness', 'Sweating', 'Weakness', 'Confusion'];

function parseAlertPreference(rawValue: string | null | undefined) {
  if (!rawValue) {
    return {
      alert_threshold: '<70',
      custom_alert_threshold: '',
      hypo_symptoms: [] as string[],
    };
  }

  try {
    const parsed = JSON.parse(rawValue);
    return {
      alert_threshold: parsed?.threshold || '<70',
      custom_alert_threshold: parsed?.custom_threshold || '',
      hypo_symptoms: Array.isArray(parsed?.symptoms) ? parsed.symptoms : [],
    };
  } catch {
    return {
      alert_threshold: '<70',
      custom_alert_threshold: '',
      hypo_symptoms: [],
    };
  }
}

export function EditProfileForm({ userId, initialData, onSuccess, onCancel }: EditProfileFormProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const parsedAlertPreference = parseAlertPreference(initialData?.alert_preference);
  const initialFormData = {
    full_name: initialData?.full_name || '',
    age: initialData?.age ?? '',
    gender: initialData?.gender || '',
    weight: initialData?.weight ?? '',
    diabetes_type: initialData?.diabetes_type || '',
    diagnosis_date: initialData?.diagnosis_date || '',
    insulin_usage: Boolean(initialData?.insulin_usage),
    insulin_type: initialData?.insulin_type || '',
    insulin_dosage_range: initialData?.insulin_dosage_range || '',
    monitoring_mode: initialData?.monitoring_mode === 'Manual' ? 'Glucometer' : (initialData?.monitoring_mode || ''),
    cgm_brand: initialData?.cgm_brand || '',
    reading_frequency: initialData?.reading_frequency || '',
    diet_type: initialData?.diet_type || '',
    skip_meals: Boolean(initialData?.skip_meals),
    breakfast: initialData?.meal_times?.breakfast || '',
    lunch: initialData?.meal_times?.lunch || '',
    dinner: initialData?.meal_times?.dinner || '',
    activity_level: initialData?.activity_level || '',
    exercise_frequency: initialData?.exercise_frequency || '',
    sleep_start_time: initialData?.sleep_start_time || '',
    sleep_end_time: initialData?.sleep_end_time || '',
    hypo_frequency: initialData?.hypo_frequency || '',
    hypo_timing: Array.isArray(initialData?.hypo_timing) ? initialData.hypo_timing : [],
    hypo_symptoms: parsedAlertPreference.hypo_symptoms,
    alert_threshold: parsedAlertPreference.alert_threshold,
    custom_alert_threshold: parsedAlertPreference.custom_alert_threshold,
    hba1c: initialData?.hba1c ?? '',
    medical_summary: initialData?.medical_summary || '',
    prescription_summary: initialData?.prescription_summary || '',
  };

  const [formData, setFormData] = useState(initialFormData);
  const [initialSnapshot] = useState(() => JSON.stringify(initialFormData));

  const isDirty = initialSnapshot !== JSON.stringify(formData);

  const updateField = (key: string, value: unknown) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const toggleArrayItem = (key: 'hypo_timing' | 'hypo_symptoms', value: string) => {
    setFormData((prev) => {
      const current = prev[key] as string[];
      const next = current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value];
      return { ...prev, [key]: next };
    });
  };

  const onSubmit = async () => {
    try {
      setIsSubmitting(true);

      if (!formData.full_name?.trim() || !formData.age || !formData.diabetes_type) {
        toast({
          title: 'Validation error',
          description: 'Full name, age, and diabetes type are required.',
          variant: 'destructive',
        });
        return;
      }

      const payload = {
        full_name: formData.full_name,
        age: Number(formData.age),
        gender: formData.gender || null,
        weight: formData.weight ? Number(formData.weight) : undefined,
        diabetes_type: formData.diabetes_type,
        diagnosis_date: formData.diagnosis_date || null,
        insulin_usage: formData.insulin_usage,
        insulin_type: formData.insulin_usage ? (formData.insulin_type || null) : null,
        insulin_dosage_range: formData.insulin_usage ? (formData.insulin_dosage_range || null) : null,
        monitoring_mode: formData.monitoring_mode === 'Glucometer' ? 'Manual' : formData.monitoring_mode,
        cgm_brand: formData.monitoring_mode === 'CGM' ? (formData.cgm_brand || null) : null,
        reading_frequency: formData.reading_frequency || null,
        meal_times: {
          breakfast: formData.breakfast || '',
          lunch: formData.lunch || '',
          dinner: formData.dinner || '',
        },
        skip_meals: formData.skip_meals,
        diet_type: formData.diet_type || null,
        activity_level: formData.activity_level || null,
        exercise_frequency: formData.exercise_frequency || null,
        sleep_start_time: formData.sleep_start_time || null,
        sleep_end_time: formData.sleep_end_time || null,
        hypo_frequency: formData.hypo_frequency || null,
        hypo_timing: formData.hypo_timing,
        hypo_symptoms: formData.hypo_symptoms,
        alert_threshold: formData.alert_threshold || null,
        custom_alert_threshold:
          formData.alert_threshold === 'Custom' ? (formData.custom_alert_threshold || null) : null,
        hba1c: formData.hba1c ? Number(formData.hba1c) : undefined,
        medical_summary: formData.medical_summary || null,
        prescription_summary: formData.prescription_summary || null,
      };

      await updateProfile(payload);

      toast({
        title: 'Success',
        description: 'Profile updated successfully!',
      });
      onSuccess();
    } catch (error) {
      console.error('Error updating profile:', error);
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to update profile.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="glass rounded-xl p-4 border border-border space-y-4">
        <h3 className="text-base font-semibold">Basic Profile</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="full_name">Full Name</Label>
            <Input id="full_name" value={formData.full_name} onChange={(e) => updateField('full_name', e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="age">Age</Label>
            <Input id="age" type="number" value={formData.age} onChange={(e) => updateField('age', e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Gender</Label>
            <Select value={formData.gender || ''} onValueChange={(value) => updateField('gender', value)}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Male">Male</SelectItem>
                <SelectItem value="Female">Female</SelectItem>
                <SelectItem value="Other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="weight">Weight (kg)</Label>
            <Input id="weight" type="number" step="0.1" value={formData.weight} onChange={(e) => updateField('weight', e.target.value)} />
          </div>
        </div>
      </section>

      <section className="glass rounded-xl p-4 border border-border space-y-4">
        <h3 className="text-base font-semibold">Diabetes Profile</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Diabetes Type</Label>
            <Select value={formData.diabetes_type || ''} onValueChange={(value) => updateField('diabetes_type', value)}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Type 1">Type 1</SelectItem>
                <SelectItem value="Type 2">Type 2</SelectItem>
                <SelectItem value="Prediabetes">Prediabetes</SelectItem>
                <SelectItem value="Other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="diagnosis_date">Diagnosis Date</Label>
            <Input id="diagnosis_date" type="date" value={formData.diagnosis_date} onChange={(e) => updateField('diagnosis_date', e.target.value)} />
          </div>
          <div className="flex items-center gap-2 pt-6">
            <Switch checked={formData.insulin_usage} onCheckedChange={(checked) => updateField('insulin_usage', checked)} />
            <Label>Insulin Usage</Label>
          </div>
        </div>
        {formData.insulin_usage && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Insulin Type</Label>
              <Select value={formData.insulin_type || ''} onValueChange={(value) => updateField('insulin_type', value)}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Rapid-acting">Rapid</SelectItem>
                  <SelectItem value="Long-acting">Long</SelectItem>
                  <SelectItem value="Both">Both</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="insulin_dosage_range">Dosage Range</Label>
              <Input id="insulin_dosage_range" value={formData.insulin_dosage_range} onChange={(e) => updateField('insulin_dosage_range', e.target.value)} />
            </div>
          </div>
        )}
      </section>

      <section className="glass rounded-xl p-4 border border-border space-y-4">
        <h3 className="text-base font-semibold">Monitoring Mode</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Monitoring Method</Label>
            <Select value={formData.monitoring_mode || ''} onValueChange={(value) => updateField('monitoring_mode', value)}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="CGM">CGM</SelectItem>
                <SelectItem value="Glucometer">Glucometer</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Reading Frequency</Label>
            <Select value={formData.reading_frequency || ''} onValueChange={(value) => updateField('reading_frequency', value)}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="1-2">1-2 / day</SelectItem>
                <SelectItem value="3-4">3-4 / day</SelectItem>
                <SelectItem value="5+">5+ / day</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {formData.monitoring_mode === 'CGM' && (
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="cgm_brand">Device Name</Label>
              <Input id="cgm_brand" value={formData.cgm_brand} onChange={(e) => updateField('cgm_brand', e.target.value)} />
            </div>
          )}
        </div>
      </section>

      <section className="glass rounded-xl p-4 border border-border space-y-4">
        <h3 className="text-base font-semibold">Lifestyle & Routine</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Diet Type</Label>
            <Select value={formData.diet_type || ''} onValueChange={(value) => updateField('diet_type', value)}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Regular">Regular</SelectItem>
                <SelectItem value="Low-carb">Low-carb</SelectItem>
                <SelectItem value="Keto">Keto</SelectItem>
                <SelectItem value="Other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2 pt-6">
            <Switch checked={formData.skip_meals} onCheckedChange={(checked) => updateField('skip_meals', checked)} />
            <Label>Skip Meals</Label>
          </div>
          <div className="space-y-2">
            <Label htmlFor="breakfast">Breakfast</Label>
            <Input id="breakfast" type="time" value={formData.breakfast} onChange={(e) => updateField('breakfast', e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="lunch">Lunch</Label>
            <Input id="lunch" type="time" value={formData.lunch} onChange={(e) => updateField('lunch', e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dinner">Dinner</Label>
            <Input id="dinner" type="time" value={formData.dinner} onChange={(e) => updateField('dinner', e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Activity Level</Label>
            <Select value={formData.activity_level || ''} onValueChange={(value) => updateField('activity_level', value)}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Low">Low</SelectItem>
                <SelectItem value="Moderate">Moderate</SelectItem>
                <SelectItem value="High">High</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Exercise Frequency</Label>
            <Select value={formData.exercise_frequency || ''} onValueChange={(value) => updateField('exercise_frequency', value)}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Daily">Daily</SelectItem>
                <SelectItem value="Few times a week">Few times a week</SelectItem>
                <SelectItem value="Rarely">Rarely</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="sleep_start_time">Sleep Time</Label>
            <Input id="sleep_start_time" type="time" value={formData.sleep_start_time} onChange={(e) => updateField('sleep_start_time', e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sleep_end_time">Wake Time</Label>
            <Input id="sleep_end_time" type="time" value={formData.sleep_end_time} onChange={(e) => updateField('sleep_end_time', e.target.value)} />
          </div>
        </div>
      </section>

      <section className="glass rounded-xl p-4 border border-border space-y-4">
        <h3 className="text-base font-semibold">Hypoglycaemia Risk Behavior</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Frequency</Label>
            <Select value={formData.hypo_frequency || ''} onValueChange={(value) => updateField('hypo_frequency', value)}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Rare">Rare</SelectItem>
                <SelectItem value="Weekly">Weekly</SelectItem>
                <SelectItem value="Frequent">Frequent</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Alert Threshold</Label>
            <Select value={formData.alert_threshold || ''} onValueChange={(value) => updateField('alert_threshold', value)}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="<80">&lt;80</SelectItem>
                <SelectItem value="<70">&lt;70</SelectItem>
                <SelectItem value="Custom">Custom</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {formData.alert_threshold === 'Custom' && (
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="custom_alert_threshold">Custom Threshold</Label>
              <Input id="custom_alert_threshold" placeholder="e.g. <65" value={formData.custom_alert_threshold} onChange={(e) => updateField('custom_alert_threshold', e.target.value)} />
            </div>
          )}
          <div className="space-y-2 md:col-span-2">
            <Label>Timing</Label>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {['Morning', 'Afternoon', 'Night', 'After exercise'].map((slot) => (
                <Label key={slot} className="flex items-center gap-2 cursor-pointer text-sm">
                  <Checkbox
                    checked={formData.hypo_timing.includes(slot)}
                    onCheckedChange={() => toggleArrayItem('hypo_timing', slot)}
                  />
                  {slot}
                </Label>
              ))}
            </div>
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label>Symptoms</Label>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {SYMPTOMS.map((symptom) => (
                <Label key={symptom} className="flex items-center gap-2 cursor-pointer text-sm">
                  <Checkbox
                    checked={formData.hypo_symptoms.includes(symptom)}
                    onCheckedChange={() => toggleArrayItem('hypo_symptoms', symptom)}
                  />
                  {symptom}
                </Label>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="glass rounded-xl p-4 border border-border space-y-4">
        <h3 className="text-base font-semibold">Optional Medical Info</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="hba1c">HbA1c</Label>
            <Input id="hba1c" type="number" step="0.1" value={formData.hba1c} onChange={(e) => updateField('hba1c', e.target.value)} />
          </div>
          <div className="md:col-span-2 space-y-2">
            <Label htmlFor="medical_summary">Medical Notes</Label>
            <Textarea id="medical_summary" rows={4} value={formData.medical_summary} onChange={(e) => updateField('medical_summary', e.target.value)} />
          </div>
          <div className="md:col-span-2 space-y-2">
            <Label htmlFor="prescription_summary">Current Medications</Label>
            <Textarea id="prescription_summary" rows={4} value={formData.prescription_summary} onChange={(e) => updateField('prescription_summary', e.target.value)} />
          </div>
        </div>
      </section>

      <div className="flex gap-3 justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
        <Button
          type="button"
          onClick={() => void onSubmit()}
          disabled={isSubmitting || !isDirty}
        >
          {isSubmitting ? 'Saving...' : 'Save Changes'}
        </Button>
      </div>
    </div>
  );
}
