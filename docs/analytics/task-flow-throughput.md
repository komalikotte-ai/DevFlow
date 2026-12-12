# Task flow throughput semantics

The task-flow report counts every recorded status transition in transition totals. Completed-task throughput is different: each task contributes exactly once, on the date of its earliest recorded `DONE` transition in the requested reporting window. Repeated `DONE` events remain visible as transitions but do not inflate daily completed-task throughput or the cycle-time sample.
