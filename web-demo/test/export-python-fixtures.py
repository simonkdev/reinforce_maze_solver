"""Generate deterministic parity fixtures with the unchanged desktop trainer."""
import json
from pathlib import Path
import sys
from unittest.mock import patch

import numpy as np
import tensorflow as tf

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from policy import Policy
from reinforce import Reinforce
from ui.shared import training

N = 14

def make_cases():
    open_maze = training.default_maze(N - 2, N - 2)
    open_maze[6][5:9] = [1] * 4
    open_maze[7][5:9] = [1] * 4
    corridor = [[1] * N for _ in range(N)]
    corridor[7] = [2] + [0] * (N - 2) + [3]
    short = [[1] * N for _ in range(N)]
    short[6][0] = 2
    short[7][0] = 3
    return [
        ("open", open_maze, dict(epochs=4, sampling_quantity=6, episode_limit=27, eval_episodes=5), 607),
        ("corridor", corridor, dict(epochs=5, sampling_quantity=8, episode_limit=35, eval_episodes=10), 717),
        ("early-stop", short, dict(epochs=4, sampling_quantity=5, episode_limit=4, eval_episodes=4), 71),
    ]


def export(name, maze, options, seed):
    fixed_logits = (np.sin(np.arange(N * N * 4) * .371) * .011).astype(np.float32)
    captured = []
    rng = seed
    original_init = Policy.__init__

    def rng_choice(count, p):
        nonlocal rng
        rng = (1664525 * rng + 1013904223) & 0xFFFFFFFF
        cumulative = np.cumsum(np.asarray(p, dtype=np.float64))
        return min(int(np.searchsorted(cumulative, (rng / 2**32) * cumulative[-1], side="right")), count - 1)

    def intercept_policy(policy):
        original_init(policy)
        policy.model.logits.assign(fixed_logits.reshape(N, N, 4))
        apply = policy.optimizer.apply_gradients
        def intercept_update(pairs):
            pairs = list(pairs)
            captured[-1]["gradient"] = tf.convert_to_tensor(pairs[0][0]).numpy().reshape(-1).tolist()
            outcome = apply(pairs)
            captured[-1]["logits"] = policy.model.logits.numpy().reshape(-1).tolist()
            return outcome
        policy.optimizer.apply_gradients = intercept_update

    def capture_loss(agent):
        loss = original_loss(agent)
        episodes = [
            {"success": bool(np.array_equal(trajectory[-1].new_state, agent.maze_end)), "steps": [
                {"cell": int(step.initial_state[0][0] * N + step.initial_state[0][1]),
                 "next": int(step.new_state[0][0] * N + step.new_state[0][1]),
                 "action": step.action_index, "reward": step.new_reward}
                for step in trajectory]}
            for trajectory in agent.trajectories
        ]
        captured.append({
            "episodes": episodes,
            "returns": [step.expected_reward for trajectory in agent.trajectories for step in trajectory],
            "probabilities": agent.policy_matrix.reshape(-1).tolist(),
        })
        return loss

    original_loss = Reinforce.get_policy_loss
    with patch.object(Policy, "__init__", intercept_policy), patch.object(Reinforce, "get_policy_loss", capture_loss), patch.object(np.random, "choice", rng_choice):
        result = training.train_from_matrix(maze, training.TrainConfig(**options))
    for row in result["history"]:
        del row["seconds"]
    del result["seconds"]
    return {"name": name, "options": options, "seed": seed, "initialLogits": fixed_logits.tolist(), "debug": captured, "output": result}


if __name__ == "__main__":
    data = {"tensorflow": tf.__version__, "keras": tf.keras.__version__, "cases": [export(*case) for case in make_cases()]}
    print(json.dumps(data, separators=(",", ":"), allow_nan=False))
