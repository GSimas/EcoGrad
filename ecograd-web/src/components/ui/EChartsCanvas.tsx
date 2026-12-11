// Keep both the renderer and its word-cloud extension in the deferred drawing chunk.
import ReactEChartsCore from 'echarts-for-react/lib/core';
import type { ComponentProps } from 'react';
import { echarts } from '../../lib/echarts-nucleo';

type Props = Omit<ComponentProps<typeof ReactEChartsCore>, 'echarts'>;
export default function ReactECharts(props: Props) {
  return <ReactEChartsCore echarts={echarts} {...props} />;
}
