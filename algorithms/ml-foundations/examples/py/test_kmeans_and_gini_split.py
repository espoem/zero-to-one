"""Compares the small implementations with scikit-learn and shows where each model family fails."""

import numpy as np
import pytest
from kmeans_and_gini_split import best_gini_split, k_means
from sklearn.cluster import AgglomerativeClustering, KMeans
from sklearn.datasets import load_breast_cancer, load_iris, make_moons
from sklearn.decomposition import PCA
from sklearn.ensemble import (
    HistGradientBoostingClassifier,
    HistGradientBoostingRegressor,
    RandomForestClassifier,
)
from sklearn.linear_model import LinearRegression
from sklearn.model_selection import cross_val_score, train_test_split
from sklearn.naive_bayes import GaussianNB
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier


@pytest.mark.parametrize("seed", range(10))
def test_k_means_reaches_the_result_of_scikit_learn(seed: int) -> None:
    points = load_iris().data
    start = np.random.default_rng(seed).choice(points, size=3, replace=False)
    ours = k_means(points, start)
    reference = KMeans(3, init=start, n_init=1, tol=0, algorithm="lloyd").fit(points)
    assert np.array_equal(ours.labels, reference.labels_)
    assert ours.inertia == pytest.approx(reference.inertia_)


@pytest.mark.parametrize("feature", range(30))
def test_gini_split_matches_the_root_of_a_scikit_learn_tree(feature: int) -> None:
    data = load_breast_cancer()
    column = data.data[:, [feature]]
    ours = best_gini_split(column, data.target)
    assert ours is not None
    tree = DecisionTreeClassifier(max_depth=1).fit(column, data.target).tree_
    children = tree.impurity[1:3] @ tree.n_node_samples[1:3] / tree.n_node_samples[0]
    assert ours.impurity == pytest.approx(children)
    assert ours.threshold == pytest.approx(tree.threshold[0])


def test_scaling_changes_distance_models_but_not_trees() -> None:
    x, y = load_breast_cancer(return_X_y=True)
    stretched = x.copy()
    stretched[:, 0] *= 1024
    knn = KNeighborsClassifier()
    tree = DecisionTreeClassifier(random_state=0)
    scaled_knn = make_pipeline(StandardScaler(), KNeighborsClassifier())
    assert (
        cross_val_score(knn, stretched, y).mean() < cross_val_score(scaled_knn, x, y).mean() - 0.03
    )
    assert np.array_equal(tree.fit(x, y).predict(x), tree.fit(stretched, y).predict(stretched))


def test_a_full_tree_memorizes_noise_and_a_forest_generalizes_better() -> None:
    x, y = make_moons(1000, noise=0.35, random_state=0)
    x_train, x_test, y_train, y_test = train_test_split(x, y, random_state=0)
    tree = DecisionTreeClassifier(random_state=0).fit(x_train, y_train)
    forest = RandomForestClassifier(300, min_samples_leaf=5, random_state=0).fit(x_train, y_train)
    assert tree.score(x_train, y_train) == 1.0
    assert forest.score(x_test, y_test) > tree.score(x_test, y_test) + 0.02


def test_naive_bayes_becomes_too_sure_when_a_feature_is_copied() -> None:
    rng = np.random.default_rng(0)
    y = np.repeat([0, 1], 500)
    x = rng.normal(y, 1.0)[:, None]
    once = GaussianNB().fit(x, y).predict_proba([[1.0]])[0, 1]
    ten_times = GaussianNB().fit(np.repeat(x, 10, axis=1), y).predict_proba([[1.0] * 10])[0, 1]
    assert once < 0.7
    assert ten_times > 0.95


def test_a_kernel_separates_moons_and_k_means_does_not() -> None:
    x, y = make_moons(300, noise=0.05, random_state=0)
    assert SVC(kernel="rbf", gamma=2).fit(x, y).score(x, y) == 1.0
    assert SVC(kernel="linear").fit(x, y).score(x, y) < 0.95
    k_means_labels = KMeans(2, random_state=0).fit_predict(x)
    chained = AgglomerativeClustering(2, linkage="single").fit_predict(x)
    assert max((k_means_labels == y).mean(), (k_means_labels != y).mean()) < 0.9
    assert max((chained == y).mean(), (chained != y).mean()) == 1.0


def test_trees_cannot_extrapolate_a_trend() -> None:
    x = np.arange(200.0)[:, None]
    y = 3 * x[:, 0]
    boosted = HistGradientBoostingRegressor(random_state=0).fit(x, y)
    assert boosted.predict([[400.0]])[0] <= y.max()
    assert LinearRegression().fit(x, y).predict([[400.0]])[0] == pytest.approx(1200)


def test_boosting_accepts_missing_values() -> None:
    x, y = load_breast_cancer(return_X_y=True)
    x[np.random.default_rng(0).random(x.shape) < 0.2] = np.nan
    assert cross_val_score(HistGradientBoostingClassifier(random_state=0), x, y).mean() > 0.9


def test_pca_drops_a_small_feature_that_decides_the_class() -> None:
    rng = np.random.default_rng(0)
    y = np.repeat([0, 1], 200)
    noise = rng.normal(0, 100, 400)
    signal = y + rng.normal(0, 0.05, 400)
    x = np.column_stack([noise, signal])
    pca = PCA(1).fit(x)
    assert pca.explained_variance_ratio_[0] > 0.999
    after = cross_val_score(KNeighborsClassifier(), pca.transform(x), y).mean()
    assert after < 0.65
    assert cross_val_score(KNeighborsClassifier(), x[:, [1]], y).mean() == 1.0
