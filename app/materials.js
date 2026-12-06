/* Ẹhugbo AI Research Planner: class materials, each studied as a separate 3-day plan.
 * Page ranges for blocks are estimates inside each day's confirmed range; edit them in the app.
 * The KNN teaching data below is invented practice data, not Ẹhugbo speech data. */
(function () {
  window.MATERIALS = [
    {
      id: "skl-supervised",
      title: "Supervised Learning with scikit-learn",
      kind: "Class document",
      pages: 71,
      source: "Course material you provided (71 pages)",
      flagship: "Every flagship model is a supervised classifier: Ẹhugbo phrase in, intent label out. These pages teach the train/test/evaluate loop you will reuse for every Ẹhugbo experiment.",
      needed: "now",
      action: "Run KNN on the five invented recordings by hand, then in scikit-learn, and compare the answers.",
      prior: {
        source: "Pedregosa et al. (2011), Scikit-learn: Machine Learning in Python, JMLR 12: 2825–2830",
        url: "https://jmlr.org/papers/v12/pedregosa11a.html",
        didWell: "A consistent fit/predict/score interface, so the same evaluation code works for every model.",
        limitation: "The library makes it easy to score on the wrong split. Nothing stops you from tuning on the test set; you must keep a held-out set yourself.",
        optional: true,
      },
      days: [
        {
          d: 1, pages: "1–24", title: "Foundations, KNN, testing and accuracy, regression intro",
          blocks: [
            {
              id: "d1b1", title: "Foundations: features, labels and the supervised set-up", pages: "1–6", pagesEstimated: true, mins: 40,
              worked: "A dataset is a table: each row is one example, the feature columns describe it and the target column is what we want to predict. In Python, X[0] is the first row (indexing starts at 0). A numeric target such as a price makes this a regression problem; a category such as greeting / asking_price makes it a classification problem.",
              exercise: { q: "(1) In the list durations = [1, 2, 4, 7, 8], what is durations[0]? (2) Is “predict the price in naira” classification or regression? (3) For the flagship assistant, what does the model predict from an Ẹhugbo phrase?", reveal: "(1) 1. Python counts from 0. (2) Regression: the target is a number. (3) The intent label, e.g. asking_price, so the assistant can choose a reviewed Ẹhugbo reply. It does not translate the phrase into English; English glosses are for your notes, not the model's output." },
              assess: "Explain in two sentences the difference between a feature and a label, using an Ẹhugbo phrase as the example.",
            },
            {
              id: "d1b2", title: "KNN challenge: classify a 5.2-second recording with k = 3", pages: "7–12", pagesEstimated: true, mins: 35,
              worked: "K-nearest neighbours stores the training examples. To classify a new one it measures the distance to every stored example, takes the k closest and returns the majority label. With one feature, distance is just the absolute difference.",
              data: [["A", 1, "greeting"], ["B", 2, "greeting"], ["C", 4, "asking_price"], ["D", 7, "asking_price"], ["E", 8, "asking_price"]],
              dataNote: "Invented teaching data: five recordings with their length in seconds and a label. Real Ẹhugbo recordings need consent and speaker review.",
              exercise: { q: "A new recording lasts 5.2 seconds. With k = 3, which label does KNN predict? Work out all five distances before you decide, and write them down.", reveal: "Distances from 5.2 s: A = 4.2, B = 3.2, C = 1.2, D = 1.8, E = 2.8. The three nearest are C (1.2), D (1.8) and E (2.8), all asking_price, so KNN predicts asking_price (3 of 3 votes). B is fourth (3.2), so it does not vote. Caution: duration is a weak feature. A long greeting would be misclassified, which is why later weeks use the words themselves." },
              code: "from sklearn.neighbors import KNeighborsClassifier\nX = [[1], [2], [4], [7], [8]]\ny = [\"greeting\", \"greeting\", \"asking_price\", \"asking_price\", \"asking_price\"]\nknn = KNeighborsClassifier(n_neighbors=3).fit(X, y)\nprint(knn.predict([[5.2]]))",
              assess: "Change k to 5. Which label wins now, and by how many votes? Why can a large k be a problem with only five examples?",
            },
            {
              id: "d1b3", title: "Measuring model performance: train/test split and accuracy", pages: "13–19", pagesEstimated: true, mins: 40,
              worked: "Never score a model on the examples it learned from. train_test_split holds some rows back; accuracy = correct predictions ÷ test examples. Always report the denominator: “4/5 correct (80%)” rather than “80%”.",
              exercise: { q: "A model gets 9 of 12 test phrases right. Write the accuracy with its denominator. Why might 12 test phrases be too few to trust?", reveal: "9/12 = 75%. With 12 items, one more or one fewer correct changes accuracy by about 8 points, so the estimate is very uncertain. Report the counts and collect more reviewed test phrases before you claim anything." },
              assess: "Split 20 invented examples 75/25 with random_state=0 and report accuracy as x/n.",
            },
            {
              id: "d1b4", title: "Introduction to regression", pages: "20–24", pagesEstimated: true, mins: 35,
              worked: "Regression predicts a number. LinearRegression fits a line; the error is measured with metrics such as mean absolute error (MAE), in the target's own units.",
              exercise: { q: "Predicted prices are 100, 150, 200 and the true prices are 110, 140, 230. Compute the MAE.", reveal: "The errors are 10, 10 and 30, so MAE = 50/3 ≈ 16.7 (in the same units as the price)." },
              assess: "Name one flagship sub-problem that is regression and one that is classification.",
            },
          ],
        },
        {
          d: 2, pages: "25–51", title: "Cross-validation, regularisation, classification metrics, logistic regression, ROC, tuning",
          blocks: [
            { id: "d2b1", title: "Cross-validation", pages: "25–31", pagesEstimated: true, mins: 40,
              worked: "k-fold cross-validation trains and tests k times on different folds, giving k scores. Report the mean and the spread.",
              exercise: { q: "5-fold scores: 0.6, 0.8, 0.7, 0.9, 0.5. Give the mean and range. What does the spread tell you?", reveal: "Mean 0.70, range 0.5–0.9. The large spread means the result depends heavily on which phrases are in the test fold, which is typical with small data." },
              assess: "Explain why cross-validation is especially useful when you only have about 40 reviewed Ẹhugbo phrases." },
            { id: "d2b2", title: "Regularisation (ridge and lasso)", pages: "32–37", pagesEstimated: true, mins: 35,
              worked: "Regularisation penalises large coefficients to reduce overfitting. Larger alpha means a simpler model.",
              exercise: { q: "Training accuracy is 100% and test accuracy is 55%. What is happening, and what does regularisation try to do?", reveal: "Overfitting: the model memorised the training set. Regularisation simplifies the model so it generalises better; check that the test score improves." },
              assess: "Sketch how training and test scores change as alpha increases." },
            { id: "d2b3", title: "Classification metrics, logistic regression and ROC", pages: "38–46", pagesEstimated: true, mins: 50,
              worked: "The confusion matrix gives true and false positives and negatives. Precision = TP/(TP+FP); recall = TP/(TP+FN). Logistic regression outputs probabilities; the ROC curve shows the trade-off across thresholds.",
              exercise: { q: "Out of 10 asking_price test phrases, the model finds 7 and also wrongly labels 2 greetings as asking_price. Compute precision and recall for asking_price.", reveal: "TP = 7, FN = 3, FP = 2. Precision = 7/9 ≈ 0.78; recall = 7/10 = 0.70." },
              assess: "Which error is worse for the assistant, a missed asking_price or a false one? Justify it in one sentence." },
            { id: "d2b4", title: "Hyperparameter tuning", pages: "47–51", pagesEstimated: true, mins: 35,
              worked: "GridSearchCV tries parameter combinations with cross-validation. Tune on training folds only, then test once.",
              exercise: { q: "Why must the test set stay untouched until tuning is finished?", reveal: "Tuning on it leaks information, so the final score is optimistic and no longer an honest estimate." },
              assess: "Tune k for KNN with GridSearchCV on invented data and report the best k with its cross-validated score." },
          ],
        },
        {
          d: 3, pages: "52–71", title: "Preprocessing, missing data, scaling, pipelines, model comparison, assessment",
          blocks: [
            { id: "d3b1", title: "Categorical features and dummy variables", pages: "52–56", pagesEstimated: true, mins: 35,
              worked: "Models need numbers. One-hot encoding turns a category (e.g. speaker region) into 0/1 columns.",
              exercise: { q: "A column has the values market, home and church. How many one-hot columns do you get, and why might you drop one?", reveal: "Three, one per category. Dropping one avoids redundant columns for linear models (the dropped category is implied when the others are 0)." },
              assess: "Encode a small invented context column and print the result." },
            { id: "d3b2", title: "Missing data and pipelines", pages: "57–62", pagesEstimated: true, mins: 40,
              worked: "SimpleImputer fills gaps; a Pipeline chains preprocessing and model steps so the same steps are fitted only on training data.",
              exercise: { q: "Why fit the imputer inside a pipeline rather than on the full dataset first?", reveal: "Fitting on the full data leaks test information into training (the imputed values use test rows). A pipeline fits each step on the training folds only." },
              assess: "Build a two-step pipeline (imputer + classifier) and cross-validate it." },
            { id: "d3b3", title: "Centering and scaling", pages: "63–66", pagesEstimated: true, mins: 30,
              worked: "Distance-based models such as KNN are sensitive to feature scale. StandardScaler gives each feature mean 0 and standard deviation 1.",
              exercise: { q: "Features: duration in seconds (1–8) and loudness (0–3000). Without scaling, which feature dominates KNN distances?", reveal: "Loudness: its range is far larger, so it swamps duration in the distance. Scale both first." },
              assess: "Compare KNN accuracy with and without scaling on invented two-feature data." },
            { id: "d3b4", title: "Comparing models and final assessment", pages: "67–71", pagesEstimated: true, mins: 45,
              worked: "Compare models on the same folds, with the same metric and a baseline. Pick the simplest model that is reliably better.",
              exercise: { q: "KNN scores 0.72 ± 0.10 and logistic regression 0.74 ± 0.12 over the same 5 folds. Which do you choose, and what do you write?", reveal: "The difference (0.02) is well within the spread, so there is no reliable winner. Report both with their spreads, prefer the simpler or more interpretable model, and say that more data is needed." },
              assess: "Without notes: write the full train/validate/test workflow for an Ẹhugbo intent classifier in 6 steps." },
          ],
        },
      ],
    },
  ];

  // What is known about earlier study, recorded without hours, streaks or scores.
  window.PRIOR_LEARNING = {
    recordedOn: "2026-12-06",
    summary: "Day 1, Block 1 of “Supervised Learning with scikit-learn” was studied before the plan began, and feedback was given.",
    blocks: {
      "skl-supervised:d1b1": {
        state: "done",
        feedback: [
          { ok: true, text: "Correct: list indexing (Python counts from 0)." },
          { ok: true, text: "Correct: recognised a regression target (a numeric value)." },
          { ok: false, text: "Corrected: the model predicts the intent of an Ẹhugbo phrase; it does not translate it into English." },
        ],
      },
    },
    resume: { material: "skl-supervised", block: "d1b2" },
  };
})();
