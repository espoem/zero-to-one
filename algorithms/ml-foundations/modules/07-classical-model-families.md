# Module 07: Classical Model Families

Most business data is a table with a few dozen columns, and there a neural network is rarely the first choice. This module explains ten classical methods: six that learn from rows with known labels, and four that find groups, directions or a picture without labels. Each method is described by the assumption it makes, because the assumption tells you when it fails. The code uses `scikit-learn 1.9.1`; two algorithms are also written from scratch and compared with the library. The module can be read directly after [Module 02](02-ml-fundamentals-and-metrics.md), which owns pipelines, metrics and calibration.

---

## 1. Choosing a Family

| Family | Assumption | Needs scaled features | Main cost | Typical failure |
| --- | --- | :-: | --- | --- |
| Decision tree | Classes separate with cuts along single features | No | Training: a sort per feature | Learns the noise when it grows without a limit |
| Random forest | Errors of many different trees cancel out | No | Memory: hundreds of deep trees | Large and slow at prediction; cannot extrapolate |
| Gradient boosting | Many small corrections add up | No | Training is sequential | Overfits with too many rounds; cannot extrapolate |
| k-nearest neighbours | Near rows have the same label | Yes | Prediction: a search in the stored data | Distances lose meaning in many dimensions |
| Support vector machine | A wide margin separates the classes, maybe after a kernel | Yes | Training: between $n^2$ and $n^3$ for kernels | Too slow for hundreds of thousands of rows |
| Naive Bayes | Features are independent within a class | No | Almost none | Probabilities much too close to 0 or 1 |
| k-means | Groups are round and of similar size | Yes | $O(nkd)$ per round | Wrong groups for long or nested shapes |
| Hierarchical clustering | Groups consist of smaller groups | Yes | $O(n^2)$ distances | Too large for many rows; early merges are final |
| PCA | Directions with much variance matter | Usually | One matrix decomposition | Drops a small feature that decides the class |
| t-SNE | Near neighbours matter, far distances do not | Usually | Iterative optimisation | Sizes and gaps in the picture are misread |

For a table with labels, start with a linear or logistic model as the reference and compare gradient boosting with it. If boosting is not clearly better on held-out data, keep the linear model: it is easier to explain and it extrapolates.

```mermaid
flowchart TD
    Q["What do you have?"] -->|"labels"| T["Table with mixed columns"]
    Q -->|"no labels"| U["What do you want?"]
    T --> L["Logistic or linear model as reference"]
    L --> B["Gradient boosting or random forest"]
    B --> C["Better on held-out data? If not, keep the reference"]
    U -->|"groups"| K["k-means or hierarchical clustering"]
    U -->|"fewer columns"| P["PCA"]
    U -->|"a picture"| S["t-SNE, for looking only"]
```

---

## 2. Trees and Ensembles of Trees

### 2.1 Decision Trees and the Gini Split

A tree asks one question about one feature in each node, such as `age <= 42`. For a classification tree, a common measure of a node is the **Gini impurity**, the probability that two rows drawn from the node with replacement have different classes:

$$G = 1 - \sum_{k} p_k^2$$

A pure node has $G = 0$. The best split is the one with the lowest average impurity of the two children, weighted by their sizes. Trying every threshold from scratch costs $O(n^2)$ per feature. After sorting, a single pass is enough, because moving one row from right to left changes only two counters.

<!-- algorithm: BEST_GINI_SPLIT lib=../examples/ts/lib/07-kmeans-and-gini-split.ts#bestGiniSplit -->

```text
BEST_GINI_SPLIT(rows, labels)
1  best <- none
2  for each feature f
3      sort the rows by f
4      left <- all counts 0; right <- counts of all labels
5      for i <- 1 to n - 1
6          move label of row i from right to left
7          // invariant: left counts rows 1..i, right counts rows i+1..n
8          if value of row i = value of row i+1 then continue
9          impurity <- (i * G(left) + (n - i) * G(right)) / n
10         if best = none or impurity < impurity of best then best <- (f, middle of both values, impurity)
11 return best
```

**Optimizations:** Sorting with running counters reduces the work per feature from $O(n^2)$ to $O(n \log n)$; the trade-off is a sorted copy of the row order. Histogram boosting goes further: it puts the values into at most 255 bins once, so a node only scans the bins; the trade-off is that a threshold can lie only between two bins.

Implementations: [TypeScript](../examples/ts/lib/07-kmeans-and-gini-split.ts) and [Python](../examples/py/kmeans_and_gini_split.py). The tests compare the first with a search over all thresholds and the second with the root of a `DecisionTreeClassifier`.

The search is greedy: it takes the best split now and never looks ahead. For XOR data, no first split improves the impurity, although two levels separate the classes perfectly. A tree that stops because "the best split gains nothing" misses such a pattern.

A tree without limits grows until every leaf is pure and so also learns the noise. In the test with 1000 noisy points, a full tree reaches 100 % on the training rows and 81 % on the held-out rows. Limit it with `max_depth`, `min_samples_leaf` or cost-complexity pruning (`ccp_alpha`).

### 2.2 Random Forests

A forest trains many trees, each on rows drawn with replacement, and lets each split look only at a random part of the features. The predictions are averaged. If the predictions of the $B$ trees have variance $\sigma^2$ and correlation $\rho$, the variance of their average is

$$\rho\sigma^2 + \frac{1-\rho}{B}\sigma^2$$

More trees reduce only the second part. The random choice of features exists to reduce $\rho$. This explains two rules: adding trees does not cause overfitting but stops helping, and a forest of nearly equal trees is hardly better than one tree. On the same noisy points, the forest reaches 88 % on held-out rows.

The defaults differ in scikit-learn: a classifier looks at $\sqrt{d}$ features per split, a regressor at all of them. The default regressor is therefore only bagging; try `max_features=0.3`. Each tree leaves out about 37 % of the rows, so `oob_score=True` gives an estimate without a separate validation set. It is not valid for time series or grouped rows, because the left-out rows have close relatives in the training part.

### 2.3 Gradient Boosting

Boosting builds trees one after another. Each new small tree is fitted to the negative gradient of the loss, which for squared error is the remaining error, and is added with a small step $\eta$:

$$F_m(\mathbf{x}) = F_{m-1}(\mathbf{x}) + \eta\, h_m(\mathbf{x})$$

A forest reduces variance with deep trees that are independent. Boosting reduces bias with shallow trees that depend on each other, so here too many rounds **do** overfit. Use early stopping on rows that the trees do not see. `HistGradientBoostingClassifier` switches it on by itself only above 10,000 rows, and it takes a random part of the data as validation set, which is wrong for time series.

The histogram variant learns at each split to which side missing values go, so it needs no imputation. XGBoost, LightGBM and CatBoost are other implementations of the same idea; they differ in regularisation, in how trees grow and in how they encode categories.

Trees cannot continue a trend. A single tree or a forest averages training values, so its prediction never leaves their range. Boosting adds corrections, so a new combination of features can exceed the old maximum, but every value beyond the last threshold of a feature falls into the same outer leaf. Along that feature the prediction is flat: a model that saw the months 1 to 24 predicts for month 36 the same as for month 24. Predict the change instead of the level, or fit a linear trend first and let the trees learn the rest.

---

## 3. Distances, Margins and Probabilities

### 3.1 k-Nearest Neighbours

k-NN stores the training rows. A prediction finds the $k$ nearest ones and takes a vote. A small $k$ follows the noise, a large $k$ blurs the border between the classes. There is no training, so the whole cost moves to the prediction.

The distance adds up all features, so the one with the largest numbers wins. Income in crowns hides age in years completely. Scale the features inside a pipeline. In many dimensions, the nearest and the farthest row become almost equally far away for data without structure, and extra irrelevant columns make this worse. Embedding search works in hundreds of dimensions because embeddings lie close to a surface with far fewer; the index structures belong to [data-systems · Module 03](../../../architecture/data-systems/modules/03-indexing-theory-and-vector-search.md).

### 3.2 Support Vector Machines

A linear SVM looks for the border with the widest margin. With labels $y_i \in \{-1, +1\}$ it minimises

$$\frac{1}{2}\lVert\mathbf{w}\rVert^2 + C\sum_i \max\bigl(0,\; 1 - y_i(\mathbf{w}^\top\mathbf{x}_i + b)\bigr)$$

Only rows on or inside the margin influence the result; they are the **support vectors**. A large $C$ punishes errors more and gives a narrower margin.

The solution uses the rows only in dot products. A **kernel** replaces the dot product with one in a larger space that is never computed. The common RBF kernel is $K(\mathbf{x}, \mathbf{z}) = \exp(-\gamma\lVert\mathbf{x}-\mathbf{z}\rVert^2)$. A large $\gamma$ makes the influence of each row very local, up to memorising the data. Tune $C$ and $\gamma$ together and on a logarithmic scale.

An SVM returns a signed score that is proportional to the distance from the border, and no probability. `SVC(probability=True)` is deprecated since scikit-learn 1.9 and will be removed in 1.11; use `CalibratedClassifierCV(SVC(), ensemble=False)`.

### 3.3 Naive Bayes

Naive Bayes applies the Bayes rule and assumes that features are independent within a class:

$$P(y \mid \mathbf{x}) \propto P(y)\prod_j P(x_j \mid y)$$

Training only counts or averages, so it is fast and works with little data, for example for words in short texts. Implementations add logarithms, because a product of thousands of small numbers becomes zero. A word that never occurred in a class would also set the whole product to zero, so the counts start at a small number instead of zero (Laplace smoothing).

Real features depend on each other. If one feature is copied ten times, its evidence counts ten times: in the test, the probability of a class rises from 64 % to 99.7 % without any new information. The order of the classes is often still right. Use the label, and calibrate the probability before you compare it with a cost threshold ([Module 02 §3.3](02-ml-fundamentals-and-metrics.md#33-calibration--proper-scoring-rules)).

---

## 4. Structure Without Labels

### 4.1 k-Means

k-means divides rows into $k$ groups and minimises the sum of squared distances from each row to the centre of its group, called **inertia**. Lloyd's algorithm repeats two steps, and neither can increase the inertia.

<!-- algorithm: K_MEANS lib=../examples/ts/lib/07-kmeans-and-gini-split.ts#kMeans -->

```text
K_MEANS(points, centers)
1  labels <- none
2  repeat
3      assigned <- index of the nearest center for each point
4      // invariant: the inertia is not larger than in the previous round
5      if assigned = labels then return centers, labels
6      labels <- assigned
7      for each index c that labels at least one point
8          centers[c] <- mean of the points with label c
```

**Optimizations:** k-means++ picks each start centre with a probability proportional to its squared distance from the nearest centre already chosen, which avoids most bad starts for $k$ extra passes over the data. Elkan's variant uses the triangle inequality to skip distances; the trade-off is a table of $n \times k$ bounds. Mini-batches use a sample in each round, which is faster and ends with a slightly higher inertia.

The algorithm stops because the number of assignments is finite, but only in a local minimum. In the test with four points, two starts end with inertia 4 and 100. With the default start `k-means++`, scikit-learn runs only once (`n_init='auto'`); set `n_init=10` when the result matters.

The inertia always falls when $k$ grows, up to zero, so it cannot choose $k$. Compare the silhouette score, the stability between samples, and above all whether the groups lead to different decisions.

### 4.2 Hierarchical Clustering

Agglomerative clustering starts with one group for each row and always merges the two nearest groups. The result is a tree, and a cut at any height gives a number of groups. The definition of "nearest" decides the shape:

| Linkage | Distance of two groups | Effect |
| --- | --- | --- |
| Ward | Increase of the inertia | Round groups, similar to k-means |
| Complete | The farthest pair | Compact groups |
| Average | The mean of all pairs | A compromise |
| Single | The nearest pair | Follows long shapes, but one bridge of noise joins two groups |

For two interleaved half moons with little noise, single linkage finds both, and k-means cuts them with a straight line. A merge is never undone, and the distances of all pairs need $O(n^2)$ memory: 100,000 rows would need about 40 GB for each pair stored once as an 8-byte number.

### 4.3 PCA

Principal component analysis finds orthogonal directions with the largest variance. For centred data $X = U\Sigma V^\top$, the directions are the columns of $V$, and the variance along direction $i$ is $\sigma_i^2/(n-1)$. The first $r$ directions give the best linear approximation of rank $r$ for the squared error.

PCA does not know the labels. In the test, one noisy feature has more than 99.9 % of the variance, and a small second feature decides the class. One component keeps the noise, and the accuracy falls from 100 % almost to a guess. Scale features with different units first, fit PCA inside the pipeline, and choose the number of components by the final metric and not only by "95 % of the variance".

### 4.4 t-SNE

t-SNE places rows on a plane so that near neighbours stay near. It turns distances into probabilities in both spaces and minimises the Kullback–Leibler divergence between them. The heavy tail of the t-distribution on the plane leaves room between groups.

Use it only for looking at data:

- The size of a group and the distance between two groups mean little, because the method adapts to the density.
- `perplexity`, usually 5 to 50, is roughly the number of neighbours. Look at several values. Low values can show groups in pure noise.
- It learns no function: `TSNE` in scikit-learn has no `transform` for new rows, so it cannot be a step before a classifier. PCA can.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: A forecast that never exceeds last year**

- **Naive assumption / failure mode:** Gradient boosting won the comparison on shuffled rows, so the team uses it to forecast a growing demand.
- **Mechanism and observable signal:** Every date after the training period falls into the outermost leaf of each tree, so the forecast stays flat while the demand grows — observable as an error with a constant sign that grows every week, although the shuffled validation looked very good.
- **Production practice and trade-off:** Validate on later periods only, and predict the change or the rest after a linear trend — the trade-off is a second model, whose trend can also be wrong when the growth stops.

**Case 2: Customer segments that are only income bands**

- **Naive assumption / failure mode:** k-means runs on raw columns with age, number of orders and yearly income, and marketing receives five "segments".
- **Mechanism and observable signal:** Income has the largest numbers and dominates the squared distance — observable as segments that do not overlap in income and have the same distribution of all other columns; `"groups by the feature with the largest numbers when the features are not scaled"` shows the effect with four people.
- **Production practice and trade-off:** Scale the columns, take the logarithm of skewed ones, and check whether the segments are stable between two samples — the trade-off is that scaling is also a decision: it gives every column the same importance, including useless ones.

**Case 3: The most important feature is a random number**

- **Naive assumption / failure mode:** A team removes features by the attribute `feature_importances_` of a random forest and keeps the customer number, because it is near the top.
- **Mechanism and observable signal:** The attribute counts the decrease of impurity on the training rows, and a column with many different values offers many thresholds to fit noise — observable when a random column that is added on purpose ranks above real features.
- **Production practice and trade-off:** Use `permutation_importance` on held-out rows and remove identifiers before training — the trade-off is more computing time, and that correlated features share their importance, so each of them can look useless.

## Expert and Niche Boundary Cases

- **Greedy split without gain — Trigger:** two features matter only together, as in XOR. **Observable signal:** the root has no split with a lower impurity, and a tree with a required minimum gain stays a single leaf. **Blast radius:** the pattern is invisible to shallow trees and to early pruning. **Decision/containment rule:** let the tree grow and prune afterwards, or add the combined feature. Proof: [`../examples/ts/07-kmeans-and-gini-split.test.ts`](../examples/ts/07-kmeans-and-gini-split.test.ts) › `"finds no useful first split for XOR, although two levels separate it"` asserts equal impurity before and after the best root split, and 0 one level below.
- **Local minimum of k-means — Trigger:** two start centres lie in the same true group. **Observable signal:** the inertia differs between runs with different seeds. **Blast radius:** segments change after a retraining on the same data. **Decision/containment rule:** use several starts, keep the lowest inertia, and version the centres with the model. Proof: [`../examples/ts/07-kmeans-and-gini-split.test.ts`](../examples/ts/07-kmeans-and-gini-split.test.ts) › `"stops in a worse local minimum when two start centers share one group"` asserts the inertias 4 and 100.
- **Equal values on both sides of a threshold — Trigger:** a feature has repeated values, and code tests a split between two equal ones. **Observable signal:** the reported impurity is lower than any real split can reach, because `value <= threshold` sends both rows to the same side. **Blast radius:** wrong splits in all columns with rounded or whole numbers. **Decision/containment rule:** test only positions where the value changes. Proof: [`../examples/ts/07-kmeans-and-gini-split.test.ts`](../examples/ts/07-kmeans-and-gini-split.test.ts) › `"finds the same impurity as a search over all thresholds"` compares both searches on whole numbers with many repeats.

## Continuity

- **Previous module:** [Module 06: Quantization & Production ML Monitoring](06-quantization-and-ml-monitoring.md) — its drift checks and shadow deployments apply to the models of this module without change.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-learning-route) — Stop 7 of 7; it needs only Module 02 and can be read directly after it.
- **Cross-track ownership:** [architecture/data-systems · Module 03](../../../architecture/data-systems/modules/03-indexing-theory-and-vector-search.md) owns the indexes for nearest-neighbour search; this module adds only k-NN as a classifier.

## Interview Drill

### 1. Why does a random forest not overfit when you add trees, while gradient boosting does?

<details><summary>Answer</summary>

The trees of a forest are trained independently and averaged. More trees only bring the average closer to its limit $\rho\sigma^2$ (§2.2). Each boosting tree is fitted to the errors that remain, so after the real pattern is learned, the next trees fit the noise (§2.3). A forest can still overfit through trees that are too deep; the number of trees is not the cause.

</details>

### 2. Which of these models need scaled features, and why: decision tree, k-NN, RBF SVM, k-means, random forest?

<details><summary>Answer</summary>

k-NN, the RBF SVM and k-means use distances, in which the feature with the largest numbers dominates (§3.1, §3.2, §4.1). Trees and forests compare one feature with a threshold, and only the order of its values matters, so scaling changes nothing.

</details>

### 3. Your colleague chooses the number of clusters with the lowest inertia. What do you say?

<details><summary>Answer</summary>

The lowest possible inertia never grows with more clusters and is zero when each distinct row is its own cluster, so this rule always chooses the largest number (§4.1). Compare the silhouette score and the stability between samples, and ask which decisions the groups should support.

</details>

### 4. A t-SNE picture shows two groups far apart and a third one twice as large. What may you conclude?

<details><summary>Answer</summary>

Only that rows inside a group are near each other in the original space, and even that only if the picture is stable for several values of perplexity. The distances between groups and their sizes are mostly a product of the method (§4.4). Confirm the groups with a clustering in the original space or with a known label.

</details>

### 5. Naive Bayes gives 99.9 % for a wrong label. Is the model useless?

<details><summary>Answer</summary>

Not necessarily. Dependent features count the same evidence several times, which pushes the probabilities to 0 or 1, but the order of the classes can still be right (§3.3). Judge the labels with precision and recall. If a decision needs the probability, calibrate it on separate rows.

</details>

### 6. You keep the PCA components with 99 % of the variance, and the classifier gets worse. How is that possible?

<details><summary>Answer</summary>

PCA keeps variance and not information about the label (§4.3). A feature with a small variance can decide the class. Check whether the features were scaled, choose the number of components by the final metric inside cross-validation, or select features with the labels instead.

</details>
