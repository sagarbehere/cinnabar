// Every test file closes the Evolu cores it opened when it ends (R-118): a run reuses its workers, so a
// database left open lives on beside the next file's.
import { closeTestCores } from '@cinnabar/core/testing';
import { afterAll } from 'vitest';

afterAll(closeTestCores);
