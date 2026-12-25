"""Dated shelter stays from Austin, Texas (City of Austin, public domain). Used only to check one assumption, not to train."""
import pandas as pd

def load_austin(folder):
    i=pd.read_csv(f'{folder}/intakes.csv',dtype=str).drop_duplicates()
    o=pd.read_csv(f'{folder}/outcomes.csv',dtype=str).drop_duplicates()
    i['d']=pd.to_datetime(i.datetime.str[:10]); o['d']=pd.to_datetime(o.datetime.str[:10])
    i=i.sort_values('d',kind='stable'); o['d_out']=o.d; end=o.d.max()
    i['prior_stays']=i.groupby('animal_id').cumcount().clip(upper=3).astype(float)
    m=pd.merge_asof(i,o.sort_values('d',kind='stable')[['animal_id','d','d_out','outcome_type']],on='d',by='animal_id',direction='forward')
    m=m[m.animal_type.isin(['Dog','Cat'])&(m.intake_type!='Euthanasia Request')].copy()
    m['d_in']=m.d; m['end']=end
    m['dog']=(m.animal_type=='Dog').astype(float)
    x=m.age_upon_intake.str.extract(r'(-?\d+)\s+(\w+)'); m['age_years']=pd.to_numeric(x[0]).clip(lower=0)*x[1].str.rstrip('s').map({'day':1/365,'week':7/365,'month':1/12,'year':1})
    m['listed']=m.d_in+pd.Timedelta(days=5)          # many strays are collected by their owners in the first 5 days
    m['T']=(m.d_out-m.listed).dt.days; m['T']=m['T'].fillna((m.end-m.listed).dt.days).astype(float); return m[m['T']>=0]
