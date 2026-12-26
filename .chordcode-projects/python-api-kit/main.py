from processor import summarize_metrics

if __name__ == "__main__":
    samples = [12.4, 18.9, 15.2, 22.1, 19.6]
    report = summarize_metrics(samples)
    print("ChordCode Python Report:", report)
