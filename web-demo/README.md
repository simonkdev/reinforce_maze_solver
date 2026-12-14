# REINFORCE Maze Lab web demo

A TensorFlow.js CPU port of the existing desktop REINFORCE trainer. The web editor mirrors the desktop Tkinter layout, palette, tools and status labels. Run `npm ci` and `npm run dev` (see below). The separate browser fixture is a test harness, not the editor.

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

## Editor and animation

Build locally with `npm run build` or run `npm run dev`. The rendering layer is separate from the maze model and worker. Anime.js is bundled from npm and drives brush highlights, maze refresh, live training feedback and solved-route reveal in `editor-motion.js`. Motion honors the browser’s reduced-motion preference. The worker and solver don’t import it.
