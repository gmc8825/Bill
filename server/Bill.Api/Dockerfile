FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY ["Bill.Api/Bill.Api.csproj", "Bill.Api/"]
RUN dotnet restore "Bill.Api/Bill.Api.csproj"
COPY . .
WORKDIR /src/Bill.Api
RUN dotnet publish "Bill.Api.csproj" -c Release -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app
ENV ASPNETCORE_HTTP_PORTS=10000
EXPOSE 10000
COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "Bill.Api.dll"]