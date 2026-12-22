import { metricLabels, metricVisuals } from "#src/lib/metric-vocabulary.js";

export const personnelTopics = {
  "civil-cases": {
    description: "Civil cases linked to this profile.",
    label: metricLabels.civilCases,
    metric: metricVisuals.civilCases,
  },
  reports: {
    description: "Published public reports linked to this profile.",
    label: metricLabels.reports,
    metric: metricVisuals.reports,
  },
  training: {
    description: "Recorded courses, newest completion dates first.",
    label: metricLabels.training,
    metric: metricVisuals.training,
  },
} as const;

export type PersonnelTopic = keyof typeof personnelTopics;
