# Stage 1: browser maze trainer

A TensorFlow.js CPU port of the existing desktop REINFORCE trainer. Stage 1 contains the trainer and worker only; the browser fixture is a test harness, not a maze editor or a deployment.

- The board is exactly 14 × 14 visible cells, including the border. Wall/start/end semantics match the desktop editor.
- The algorithm, reward shaping, hyperparameters, evaluation and early-stop condition are unchanged. The policy is a table with four action logits per cell. Adam uses the Keras epsilon placement, not the stock TensorFlow.js optimizer's placement.
- No network, persistent storage, UI dependencies or animation library are needed for training.
- The worker accepts `{type: 'train', id, maze}` or `{type: 'cancel', id}` and reports progress, completion, cancellation or validation errors with the same ID. It permits one run at a time. A future UI can terminate the worker immediately as well.

## Compare with Python

With Node 24, run `npm ci` and `npm test` from this folder. The test replays the same initial logits and random draws as Python, comparing sampled trajectories, masked probabilities, returns, gradients, Adam updates, evaluation and early stopping. Discrete outputs are compared exactly; floating-point outputs use explicit tolerances. The default random number streams and floating-point reduction order are not identical between runtimes.

The fixture was generated from the unmodified desktop source at `adc2a62188c3c31362ec01968224376f8621de4e`, Python 3.12, TensorFlow 2.22.0, Keras 3.16.0 and NumPy 2.5.5. To regenerate from this folder after installing those versions and the desktop's other dependencies:

```sh
TF_ENABLE_ONEDNN_OPTS=0 python test/export-python-fixtures.py > /tmp/maze-python-reference.json
gzip -n -9 -c /tmp/maze-python-reference.json > test/python-reference.json.gz
```

For the browser worker smoke test, run `npm run build:browser-test` and serve `dist/browser` at a local HTTP root. It trains and solves a 13-step corridor, rejects an unreachable maze, and cancels an active run. For CSP testing, use `default-src 'none'; script-src 'self'; worker-src 'self'; connect-src 'none'` on both HTML and worker responses.

## UI follow-on

Use the Tkinter layout, palette, tools and status labels as the reference. Keep browser UI rendering separate from the worker adapter. Small future animations can target DOM elements from a separate UI module, so they don't change maze state or training. Anime.js is deliberately not installed in Stage 1.
