# Until Home

People take 30-day turns paying for a rescue pet's care. Your turn stops the day the pet is adopted. If the pet is still waiting, the next person takes over. Built for the Kaggle hackathon *PetFinder.my - AI Fur Good*.

The website is plain HTML, CSS and JavaScript with no dependencies. The prediction model runs in the visitor's browser. Payments are simulated.

## Run the website
```
python -m http.server 8123 --directory docs
```
Open http://localhost:8123. To publish free with GitHub Pages, choose **Settings > Pages > Deploy from a branch > main > /docs**.

## Add the widget to a listing page
```html
<iframe src="https://YOUR-SITE/embed.html?name=Sage&dog=1&age=4&breed=Jack+Russell+Terrier" title="Care turns for Sage" width="100%" height="330"></iframe>
```
Fields, all optional: `name`, `dog` (1 or 0), `age` (months), `breed`, `sex` (m or f), `neutered` (1 or 0), `injury` (0 to 2), `photos`, `quantity`, `coat`, `waited` (days already listed). `docs/listing.html` shows an example.

## Rebuild the model
Join the hackathon, then put `train.csv` and `BreedLabels.csv` from the Adoption Prediction starter data in `data/petfinder/`.
```
pip install -r requirements.txt
python src/train_malaysia.py .
python src/fill_numbers.py .
python src/demo_pets.py .
node src/test_model.js
```
The check on dated records also needs two public files:
```
curl -o data/intakes.csv  "https://data.austintexas.gov/resource/wter-evkm.csv?\$limit=300000"
curl -o data/outcomes.csv "https://data.austintexas.gov/resource/9t4d-g238.csv?\$limit=300000"
python src/check_days.py .
```

| Path | What it is |
|---|---|
| `docs/` | The website, the widget and the exported model |
| `src/malaysia.py` | Data preparation, model, tests and export |
| `src/train_malaysia.py` | Training, baselines and the final test |
| `src/check_days.py`, `src/austin.py` | Check of the "steady pace inside a band" assumption |
| `src/retrain.py` | Retrains on any rescue's own dated records |
| `src/demo_pets.py` | The fixed rule that picked the 12 demo pets |
| `src/fill_numbers.py` | Writes the measured results into the website |
| `src/test_model.js` | Checks that the browser model matches Python |
| `notebook/` | The full analysis, already run |

## The trained model
The weights are in `data/model.json`, and in `docs/model-data.js` for the website.

- **What it is:** 250 small decision trees, trained from scratch with scikit-learn. There is no large base model and no private framework.
- **What it predicts:** the chance of adoption in each of four periods (`edges`, in days since listing), given that the pet is still waiting. Together these give the chance of still waiting on any day up to 90.
- **Inputs:** the `features` list, in order. Any field can be blank.
- **File format:** each tree is a list of nodes. A leaf is `[value]`. A split is `[feature, threshold, blank goes left, left node, right node]`, and values at or below the threshold go left. Add up `base` and one leaf per tree, multiply by `slope`, add the period's `offsets` value, then apply the logistic function. `docs/model.js` does this in plain JavaScript.

### Retrain on your own records
Make a CSV with `species`, `listed` and `adopted` (dates as YYYY-MM-DD, `adopted` blank if still waiting). `src/retrain.py` lists the optional columns.
```
python src/retrain.py records.csv out
cp out/model-data.js docs/model-data.js
```
It holds back one rescuer in five for testing, and writes nothing if the new model does not beat a plain average. It needs at least 3,000 pets with 90 days of follow-up. Smaller rescues can keep the shipped model and tune it on the website.

## Data and credit
- **PetFinder.my** Adoption Prediction starter data: training and testing. The site shows 12 listings with photos to demonstrate the system. The full data is not included here.
- **City of Austin** animal shelter records, public domain: used only to check one assumption.

## Before real use
Connect a licensed payment provider, verify rescuers, move the limits and bot checks to a server, and retrain on recent records.

Code: MIT, except the photos and listing details described in `LICENSE`. Text: CC BY 4.0. Fonts in `docs/fonts`: SIL Open Font License. Built with AI coding assistance; visual design ideas from Google Stitch.
