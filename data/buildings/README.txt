把建物資料放在這個資料夾（任一種）：
1. *.pmtiles  國土測繪中心建物（含高度）轉檔，臺中分東、西兩個檔案
   來源：https://huggingface.co/datasets/yhzkiki/taiwan-nlsc-buildings （第三方整理）
2. *.geojson  WGS84 經緯度，Polygon/MultiPolygon，屬性含高度(height/h/BUILD_H)或樓層(floors/building:levels)
沒有任何檔案時，程式改用 OpenStreetMap（高度多為推估）。
