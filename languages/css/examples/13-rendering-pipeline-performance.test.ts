import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PipelineAnalyzer } from './lib/13-pipeline-analyzer.ts';

describe('Module 13: Rendering Pipeline & Performance', () => {
  it('correctly classifies composite-only animation properties', () => {
    assert.equal(PipelineAnalyzer.isCompositeOnly('transform'), true);
    assert.equal(PipelineAnalyzer.isCompositeOnly('opacity'), true);
    assert.equal(
      PipelineAnalyzer.isCompositeOnly('filter'),
      false,
      'filter triggers paint invalidation',
    );
    assert.equal(
      PipelineAnalyzer.isCompositeOnly('backdrop-filter'),
      false,
      'backdrop-filter triggers paint invalidation',
    );
    assert.equal(PipelineAnalyzer.isCompositeOnly('top'), false, 'top triggers reflow / layout');
  });

  it('verifies paint-stage invalidation for color and filter changes', () => {
    assert.equal(PipelineAnalyzer.getInvalidationStage('color'), 'paint');
    assert.equal(PipelineAnalyzer.getInvalidationStage('background-color'), 'paint');
    assert.equal(PipelineAnalyzer.getInvalidationStage('box-shadow'), 'paint');
    assert.equal(PipelineAnalyzer.getInvalidationStage('filter'), 'paint');
  });

  it('detects forced synchronous layout and layout thrashing in read/write interleaving', () => {
    // Interleaved read/write loop triggers forced layout on each read following a write
    const thrashingSequence: Array<'read' | 'write'> = [
      'write',
      'read',
      'write',
      'read',
      'write',
      'read',
    ];
    assert.equal(PipelineAnalyzer.detectLayoutThrashing(thrashingSequence), 3);

    // Batched reads first, then writes: zero thrashing events
    const batchedSequence: Array<'read' | 'write'> = [
      'read',
      'read',
      'read',
      'write',
      'write',
      'write',
    ];
    assert.equal(PipelineAnalyzer.detectLayoutThrashing(batchedSequence), 0);
  });
});
